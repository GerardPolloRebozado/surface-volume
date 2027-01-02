use anyhow::Result;
use regex::Regex;
use reqwest::{Client, Method, RequestBuilder, StatusCode};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::net::{IpAddr, SocketAddr};
use std::time::Duration;
use tokio::time::timeout;
use tracing::Instrument;

use crate::redaction;

#[derive(Deserialize)]
pub struct PlanCall {
    pub id: String,
    pub method: String,
    pub url: String,
    pub headers: Option<BTreeMap<String, String>>,
    pub body: Option<Value>,
    pub outputs: Option<BTreeMap<String, String>>,
    pub for_each: Option<String>,
    #[serde(rename = "as")]
    pub item_name: Option<String>,
    /// Absent means the call may be retried. False makes a transport error or a 5xx fatal.
    #[serde(default)]
    pub retryable: Option<bool>,
}

#[derive(Deserialize)]
pub struct ActionPlan {
    pub calls: Vec<PlanCall>,
}

#[derive(Debug)]
pub struct CallError {
    pub kind: &'static str,
    pub message: String,
    pub retry_after_ms: Option<u64>,
}

fn pick(value: &Value, parts: &[&str]) -> Option<Value> {
    if parts.is_empty() {
        return Some(value.clone());
    }

    let part = parts[0];
    if let Some(base) = part.strip_suffix("[*]") {
        let array = value.get(base)?.as_array()?;
        return Some(Value::Array(
            array
                .iter()
                .filter_map(|item| pick(item, &parts[1..]))
                .collect(),
        ));
    }

    if let Some(open) = part.find('[') {
        let base = &part[..open];
        let index: usize = part[open + 1..part.len() - 1].parse().ok()?;
        return pick(value.get(base)?.get(index)?, &parts[1..]);
    }

    pick(value.get(part)?, &parts[1..])
}

pub fn get_path(value: &Value, path: &str) -> Option<Value> {
    let trimmed = path
        .strip_prefix("$.")
        .unwrap_or(path.strip_prefix('$').unwrap_or(path));
    let parts: Vec<&str> = trimmed.split('.').filter(|part| !part.is_empty()).collect();
    pick(value, &parts)
}

fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let y = year - if month <= 2 { 1 } else { 0 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = month + if month > 2 { -3 } else { 9 };
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}

fn iso8601_utc_ms(text: &str) -> Option<i64> {
    let year: i64 = text.get(0..4)?.parse().ok()?;
    let month: i64 = text.get(5..7)?.parse().ok()?;
    let day: i64 = text.get(8..10)?.parse().ok()?;
    let hour: i64 = text.get(11..13)?.parse().ok()?;
    let minute: i64 = text.get(14..16)?.parse().ok()?;
    let second: i64 = text.get(17..19)?.parse().ok()?;
    let millis: i64 = if text.as_bytes().get(19) == Some(&b'.') {
        let end = text[20..]
            .find(|c: char| !c.is_ascii_digit())
            .map(|i| 20 + i)
            .unwrap_or(text.len());
        let raw = &text[20..end];
        let padded = format!("{:0<3}", raw);
        padded.get(0..3)?.parse().ok()?
    } else {
        0
    };
    let seconds = days_from_civil(year, month, day) * 86400 + hour * 3600 + minute * 60 + second;
    Some(seconds * 1000 + millis)
}

fn as_text(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}

fn resolve_string(text: &str, values: &Value) -> String {
    let pattern = Regex::new(r"\{\{\s*([\w.\[\]*]+)\s*\}\}").unwrap();
    pattern
        .replace_all(text, |caps: &regex::Captures| {
            get_path(values, &caps[1])
                .map(|value| as_text(&value))
                .unwrap_or_default()
        })
        .to_string()
}

fn resolve_value(value: &Value, values: &Value) -> Value {
    match value {
        Value::String(text) => Value::String(resolve_string(text, values)),
        Value::Array(items) => Value::Array(
            items
                .iter()
                .map(|item| resolve_value(item, values))
                .collect(),
        ),
        Value::Object(map) => {
            let mut out = map.clone();
            for (_, nested) in out.iter_mut() {
                *nested = resolve_value(nested, values);
            }
            Value::Object(out)
        }
        other => other.clone(),
    }
}

async fn execute_one(
    http: &Client,
    call: &PlanCall,
    values: &Value,
) -> Result<(Value, Option<CallError>)> {
    let url = resolve_string(&call.url, values);
    let target = reqwest::Url::parse(&url)
        .map(|parsed| {
            format!(
                "{}://{}{}",
                parsed.scheme(),
                parsed.host_str().unwrap_or("unknown"),
                parsed.path()
            )
        })
        .unwrap_or_else(|_| "<invalid-url>".to_string());

    let span = tracing::info_span!(
        "runner.action_call",
        "call.id" = %call.id,
        "http.request.method" = %call.method,
        "http.target" = %target,
        "error.kind" = tracing::field::Empty,
    );

    async move {
        if let Some(headers) = &call.headers {
            tracing::debug!(headers = %redaction::redact_headers(headers), "action headers");
        }
        if let Some(body) = &call.body {
            tracing::debug!(body = %redaction::redact_body(body), "action body");
        }

        let result = execute_one_inner(http, call, values, &url).await;
        if let Ok((_, Some(error))) = &result {
            tracing::Span::current().record("error.kind", error.kind);
        }
        result
    }
    .instrument(span)
    .await
}

fn prepare_request(
    http: &Client,
    target: &ResolvedTarget,
    method: Method,
    call: &PlanCall,
    values: &Value,
    url: &str,
) -> Result<RequestBuilder> {
    let client = if target.literal {
        http.clone()
    } else {
        pinned_http_client(&target.host, &target.addrs)?
    };
    let mut request = client.request(method, url);
    if let Some(headers) = &call.headers {
        for (name, value) in headers {
            request = request.header(name, resolve_string(value, values));
        }
    }
    if let Some(body) = &call.body {
        request = request.json(&resolve_value(body, values));
    }
    Ok(request)
}

async fn execute_one_inner(
    http: &Client,
    call: &PlanCall,
    values: &Value,
    url: &str,
) -> Result<(Value, Option<CallError>)> {
    let method = Method::from_bytes(call.method.as_bytes())?;
    let target = match resolve_egress(url, call_is_retryable(call)).await {
        Ok(target) => target,
        Err(error) => return Ok((Value::Null, Some(error))),
    };
    let request = match prepare_request(http, &target, method, call, values, url) {
        Ok(request) => request,
        Err(error) => return Ok((Value::Null, Some(fatal_transport(error.to_string())))),
    };

    let response = match request.send().await {
        Ok(response) => response,
        Err(error) if !call_is_retryable(call) => {
            return Ok((Value::Null, Some(fatal_transport(error.to_string()))));
        }
        Err(error) => return Err(error.into()),
    };
    let status = response.status();
    let retry_after_ms = response
        .headers()
        .get("retry-after")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<u64>().ok())
        .map(|seconds| seconds * 1000)
        .or_else(|| {
            let reset = response
                .headers()
                .get("x-ratelimit-reset")
                .and_then(|value| value.to_str().ok())
                .and_then(iso8601_utc_ms)?;
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .ok()?
                .as_millis() as i64;
            let remaining = reset.checked_sub(now)?;
            if remaining <= 0 {
                None
            } else {
                Some(remaining as u64)
            }
        });
    let bytes = match response.bytes().await {
        Ok(bytes) => bytes,
        Err(error) if !call_is_retryable(call) => {
            return Ok((Value::Null, Some(fatal_transport(error.to_string()))));
        }
        Err(error) => return Err(error.into()),
    };
    let limit = max_response_bytes();
    if response_too_large(bytes.len(), limit) {
        return Ok((
            Value::Null,
            Some(fatal_transport(format!(
                "{} response exceeds {} bytes",
                call.id, limit
            ))),
        ));
    }
    let text = String::from_utf8_lossy(&bytes);
    let parsed: Value = serde_json::from_str(text.as_ref()).unwrap_or(Value::Null);

    if !status.is_success() {
        let kind = error_kind(status, &parsed, call_is_retryable(call));
        return Ok((
            parsed,
            Some(CallError {
                kind,
                message: format!("{} returned {}", call.id, status),
                retry_after_ms: if kind == "rate_limited" {
                    retry_after_ms
                } else {
                    None
                },
            }),
        ));
    }

    Ok((parsed, None))
}

pub async fn execute_plan(http: &Client, plan: ActionPlan) -> Result<(Value, Option<CallError>)> {
    let mut values = json!({});

    for call in plan.calls {
        let items: Vec<Option<Value>> = match call
            .for_each
            .as_deref()
            .and_then(|path| get_path(&values, path))
        {
            Some(Value::Array(array)) => array.into_iter().map(Some).collect(),
            Some(other) => vec![Some(other)],
            None => vec![None],
        };

        let mut collected: BTreeMap<String, Vec<Value>> = BTreeMap::new();
        let mut responses = Vec::new();

        for item in items {
            if let Some(value) = item {
                values[call.item_name.as_deref().unwrap_or("item")] = value;
            }

            let (parsed, error) = execute_one(http, &call, &values).await?;
            if let Some(error) = error {
                return Ok((values, Some(error)));
            }

            if let Some(outputs) = &call.outputs {
                for (name, path) in outputs {
                    if let Some(value) = get_path(&parsed, path) {
                        collected.entry(name.clone()).or_default().push(value);
                    }
                }
            }
            responses.push(parsed);
        }

        if call.for_each.is_some() {
            for (name, list) in collected {
                values[name] = Value::Array(list);
            }
            values[&call.id] = Value::Array(responses);
        } else {
            if let Some(parsed) = responses.first() {
                if let Some(outputs) = &call.outputs {
                    for (name, path) in outputs {
                        if let Some(value) = get_path(parsed, path) {
                            values[name] = value;
                        }
                    }
                }
                values[&call.id] = parsed.clone();
            }
        }
    }

    Ok((values, None))
}

fn call_is_retryable(call: &PlanCall) -> bool {
    call.retryable.unwrap_or(true)
}

fn is_private_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let octets = v4.octets();
            octets[0] == 0
                || octets[0] == 10
                || octets[0] == 127
                || (octets[0] == 169 && octets[1] == 254)
                || (octets[0] == 172 && (16..=31).contains(&octets[1]))
                || (octets[0] == 192 && octets[1] == 168)
                || (octets[0] == 100 && (64..=127).contains(&octets[1]))
                || octets[0] == 224
                || octets[0] == 255
        }
        IpAddr::V6(v6) => {
            if v6.is_loopback()
                || v6.is_unique_local()
                || v6.is_unicast_link_local()
                || v6.is_multicast()
                || v6.is_unspecified()
            {
                return true;
            }
            if let Some(v4) = v6.to_ipv4_mapped() {
                return is_private_ip(IpAddr::V4(v4));
            }
            false
        }
    }
}

#[derive(Debug)]
struct ResolvedTarget {
    host: String,
    addrs: Vec<SocketAddr>,
    literal: bool,
}

async fn resolve_egress(url: &str, retryable: bool) -> Result<ResolvedTarget, CallError> {
    let parsed = reqwest::Url::parse(url).map_err(|_| CallError {
        kind: "fatal",
        message: "invalid request URL".to_string(),
        retry_after_ms: None,
    })?;

    let host = match parsed.host_str() {
        Some(host) if !host.is_empty() => host.to_string(),
        _ => {
            return Err(CallError {
                kind: "fatal",
                message: "request URL has no host".to_string(),
                retry_after_ms: None,
            })
        }
    };

    if host.eq_ignore_ascii_case("localhost") {
        return Err(CallError {
            kind: "fatal",
            message: "localhost is not allowed".to_string(),
            retry_after_ms: None,
        });
    }

    let port = parsed.port_or_known_default().unwrap_or(80);
    if let Ok(ip) = host.parse::<IpAddr>() {
        if is_private_ip(ip) {
            return Err(CallError {
                kind: "fatal",
                message: format!("private address is not allowed: {}", ip),
                retry_after_ms: None,
            });
        }
        return Ok(ResolvedTarget {
            host,
            addrs: vec![SocketAddr::new(ip, port)],
            literal: true,
        });
    }

    let address = format!("{}:{}", host, port);
    let lookup = timeout(Duration::from_secs(5), tokio::net::lookup_host(&address)).await;
    match lookup {
        Ok(Ok(addrs)) => {
            let addrs: Vec<SocketAddr> = addrs.collect();
            for addr in &addrs {
                if is_private_ip(addr.ip()) {
                    return Err(CallError {
                        kind: "fatal",
                        message: format!("{} resolves to a private address", host),
                        retry_after_ms: None,
                    });
                }
            }
            Ok(ResolvedTarget {
                host,
                addrs,
                literal: false,
            })
        }
        Ok(Err(_)) => Err(CallError {
            kind: if retryable { "retryable" } else { "fatal" },
            message: format!("could not resolve {}", host),
            retry_after_ms: None,
        }),
        Err(_) => Err(CallError {
            kind: if retryable { "retryable" } else { "fatal" },
            message: format!("DNS lookup for {} timed out", host),
            retry_after_ms: None,
        }),
    }
}

fn pinned_http_client(host: &str, addrs: &[SocketAddr]) -> Result<Client> {
    Ok(Client::builder()
        .timeout(Duration::from_millis(crate::client::env_ms(
            "PROVIDER_TIMEOUT_MS",
            30_000,
        )))
        .redirect(reqwest::redirect::Policy::none())
        .resolve_to_addrs(host, addrs)
        .build()?)
}

fn fatal_transport(message: String) -> CallError {
    CallError {
        kind: "fatal",
        message,
        retry_after_ms: None,
    }
}

fn max_response_bytes() -> usize {
    std::env::var("MAX_RESPONSE_BYTES")
        .ok()
        .and_then(|value| value.parse::<usize>().ok())
        .filter(|value| *value > 0)
        .unwrap_or(5_000_000)
}

fn response_too_large(len: usize, limit: usize) -> bool {
    len > limit
}

/// 401 is the only status that means the credential itself was rejected.
/// Gmail also uses 403 for rate limits, and that must not disable the connection.
fn error_kind(status: StatusCode, body: &Value, retryable: bool) -> &'static str {
    match status {
        StatusCode::UNAUTHORIZED => "auth_expired",
        StatusCode::FORBIDDEN if rate_limited_body(body) => "rate_limited",
        StatusCode::FORBIDDEN => "fatal",
        StatusCode::TOO_MANY_REQUESTS => "rate_limited",
        status if status.is_server_error() && retryable => "retryable",
        status if status.is_server_error() => "fatal",
        _ => "fatal",
    }
}

fn rate_limited_body(body: &Value) -> bool {
    let Some(errors) = body.pointer("/error/errors").and_then(Value::as_array) else {
        return false;
    };
    errors.iter().any(|error| {
        error
            .get("reason")
            .and_then(Value::as_str)
            .map(|reason| {
                let reason = reason.to_ascii_lowercase();
                reason.contains("ratelimit") || reason.contains("quota")
            })
            .unwrap_or(false)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_simple_and_wildcard_paths() {
        let value = json!({ "id": "abc", "items": [{ "id": "1" }, { "id": "2" }] });
        assert_eq!(get_path(&value, "$.id"), Some(json!("abc")));
        assert_eq!(get_path(&value, "$.items[*].id"), Some(json!(["1", "2"])));
    }

    #[test]
    fn parses_mastodon_reset_header() {
        assert_eq!(iso8601_utc_ms("2026-11-24T10:00:00Z"), Some(1795514400000));
        assert_eq!(
            iso8601_utc_ms("2026-11-24T10:00:00.500Z"),
            Some(1795514400500)
        );
        assert_eq!(iso8601_utc_ms("not-a-date"), None);
    }

    #[test]
    fn resolves_templates_from_earlier_calls() {
        let values = json!({ "ids": ["1", "2"] });
        assert_eq!(resolve_string("id={{ ids[0] }}", &values), "id=1");
        assert_eq!(resolve_string("{{ ids }}", &values), "[\"1\",\"2\"]");
    }

    #[test]
    fn caps_response_size() {
        assert!(!response_too_large(100, 200));
        assert!(response_too_large(201, 200));
    }

    #[test]
    fn blocks_private_addresses() {
        for address in [
            "0.0.0.0",
            "10.0.0.1",
            "100.64.0.1",
            "127.0.0.1",
            "169.254.169.254",
            "172.16.0.1",
            "192.168.1.1",
            "224.0.0.1",
            "255.255.255.255",
            "::1",
            "fd00::1",
            "fe80::1",
            "::ffff:127.0.0.1",
        ] {
            assert!(is_private_ip(address.parse().unwrap()), "{address}");
        }
        for address in ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"] {
            assert!(!is_private_ip(address.parse().unwrap()), "{address}");
        }
    }

    #[test]
    fn only_401_expires_the_credential() {
        let rate_limit = json!({
            "error": { "errors": [{ "reason": "userRateLimitExceeded" }] }
        });
        let denied = json!({
            "error": { "errors": [{ "reason": "insufficientPermissions" }] }
        });
        assert_eq!(
            error_kind(StatusCode::UNAUTHORIZED, &json!({}), true),
            "auth_expired"
        );
        assert_eq!(
            error_kind(StatusCode::FORBIDDEN, &rate_limit, true),
            "rate_limited"
        );
        assert_eq!(error_kind(StatusCode::FORBIDDEN, &denied, true), "fatal");
        assert_eq!(
            error_kind(StatusCode::INTERNAL_SERVER_ERROR, &json!({}), false),
            "fatal"
        );
        assert_eq!(
            error_kind(StatusCode::INTERNAL_SERVER_ERROR, &json!({}), true),
            "retryable"
        );
    }

    #[test]
    fn error_kind_covers_rate_limits_and_client_errors() {
        assert_eq!(
            error_kind(StatusCode::TOO_MANY_REQUESTS, &json!({}), false),
            "rate_limited"
        );
        assert_eq!(
            error_kind(
                StatusCode::FORBIDDEN,
                &json!({ "error": { "errors": [{ "reason": "QUOTA_EXCEEDED" }] } }),
                true
            ),
            "rate_limited"
        );
        assert_eq!(
            error_kind(StatusCode::UNAUTHORIZED, &json!({}), false),
            "auth_expired"
        );
        assert_eq!(error_kind(StatusCode::NOT_FOUND, &json!({}), true), "fatal");
        assert_eq!(
            error_kind(StatusCode::BAD_REQUEST, &json!({}), true),
            "fatal"
        );
    }

    #[test]
    fn rate_limit_body_detection_handles_malformed_bodies() {
        assert!(!rate_limited_body(&json!({})));
        assert!(!rate_limited_body(&json!({ "error": {} })));
        assert!(!rate_limited_body(
            &json!({ "error": { "errors": "userRateLimitExceeded" } })
        ));
        assert!(!rate_limited_body(
            &json!({ "error": { "errors": [{ "reason": 42 }] } })
        ));
        assert!(rate_limited_body(
            &json!({ "error": { "errors": [{ "reason": "USER_LIMIT" }, { "reason": "quotaExceeded" }] } })
        ));
    }

    #[test]
    fn missing_paths_resolve_to_nothing() {
        let value = json!({ "items": Value::Array(vec![]) });
        assert_eq!(get_path(&value, "$.missing"), None);
        assert_eq!(get_path(&value, "$.items[*].id"), Some(json!([])));
        assert_eq!(resolve_string("x={{ missing.deep }}", &value), "x=");
        assert_eq!(resolve_string("{{ missing }}", &value), "");
    }

    #[tokio::test]
    async fn egress_blocks_invalid_local_and_private_urls() {
        let cases: [(&str, &str); 6] = [
            ("not a url", "invalid request URL"),
            ("file:///etc/passwd", "request URL has no host"),
            ("http://localhost:8080/api", "localhost is not allowed"),
            ("http://LOCALHOST/api", "localhost is not allowed"),
            (
                "http://127.0.0.1:8080/api",
                "private address is not allowed",
            ),
            ("https://[::1]/api", "private address"),
        ];
        for (url, message_part) in cases {
            let error = resolve_egress(url, true)
                .await
                .expect_err("must be blocked");
            assert_eq!(error.kind, "fatal", "{url}");
            assert!(
                error.message.contains(message_part),
                "{url}: {}",
                error.message
            );
        }
    }

    #[tokio::test]
    async fn egress_dns_failure_honours_the_retryable_flag() {
        let retryable = resolve_egress("https://nonexistent.invalid/", true)
            .await
            .expect_err("must fail");
        assert_eq!(retryable.kind, "retryable");
        let fatal = resolve_egress("https://nonexistent.invalid/", false)
            .await
            .expect_err("must fail");
        assert_eq!(fatal.kind, "fatal");
    }

    #[tokio::test]
    async fn egress_resolution_blocks_private_literals_and_localhost() {
        for url in [
            "http://127.0.0.1:8080/api",
            "https://[::1]/api",
            "http://localhost:8080/api",
            "http://LOCALHOST/api",
            "http://10.0.0.5/api",
        ] {
            let error = resolve_egress(url, true).await.expect_err("must block");
            assert_eq!(error.kind, "fatal", "{url}");
        }
        let bad = resolve_egress("not a url", true)
            .await
            .expect_err("must fail");
        assert_eq!(bad.message, "invalid request URL");

        let public = resolve_egress("https://8.8.8.8/api", true)
            .await
            .expect("public literal passes");
        assert!(public.literal);
        assert_eq!(public.addrs[0].ip(), "8.8.8.8".parse::<IpAddr>().unwrap());
        assert_eq!(public.addrs[0].port(), 443);
    }

    #[tokio::test]
    async fn pinned_client_connects_to_the_validated_address() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut buf = [0u8; 1024];
            let _ = socket.read(&mut buf).await;
            socket
                .write_all(
                    b"HTTP/1.1 302 Found\r\nlocation: http://127.0.0.1:1/evil\r\ncontent-length: 0\r\nconnection: close\r\n\r\n",
                )
                .await
                .unwrap();
        });

        let client = pinned_http_client(
            "pinned.example",
            &[SocketAddr::from(([127, 0, 0, 1], port))],
        )
        .unwrap();
        let response = client
            .get(format!("http://pinned.example:{port}/"))
            .send()
            .await
            .unwrap();
        // Redirects are not followed, so the 302 comes straight back.
        assert_eq!(response.status(), StatusCode::FOUND);
        server.await.unwrap();
    }

    #[tokio::test]
    async fn prepared_requests_connect_to_the_validated_address() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut buf = [0u8; 1024];
            let _ = socket.read(&mut buf).await;
            socket
                .write_all(
                    b"HTTP/1.1 204 No Content\r\ncontent-length: 0\r\nconnection: close\r\n\r\n",
                )
                .await
                .unwrap();
        });

        let call: PlanCall = serde_json::from_value(json!({
            "id": "call",
            "method": "GET",
            "url": format!("http://pinned.invalid:{}/", address.port()),
        }))
        .unwrap();
        let target = ResolvedTarget {
            host: "pinned.invalid".to_string(),
            addrs: vec![address],
            literal: false,
        };
        let response = prepare_request(
            &Client::new(),
            &target,
            Method::GET,
            &call,
            &json!({}),
            &call.url,
        )
        .unwrap()
        .send()
        .await
        .expect("must connect to the validated address");
        assert_eq!(response.status(), StatusCode::NO_CONTENT);
        server.await.unwrap();
    }
}
