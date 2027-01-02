use anyhow::{anyhow, Result};
use reqwest::{redirect::Policy, StatusCode};
use serde_json::{json, Value};
use std::env;
use std::time::Duration;

use crate::telemetry;
use opentelemetry::KeyValue;

pub struct InternalApi {
    http: reqwest::Client,
    provider: reqwest::Client,
    base_url: String,
    token: String,
}

pub(crate) fn env_ms(name: &str, default: u64) -> u64 {
    env::var(name)
        .ok()
        .and_then(|value| value.parse::<u64>().ok())
        .filter(|value| *value > 0)
        .unwrap_or(default)
}

impl InternalApi {
    pub fn from_env() -> Result<Self> {
        Ok(Self {
            http: reqwest::Client::builder()
                .timeout(Duration::from_millis(env_ms(
                    "INTERNAL_API_TIMEOUT_MS",
                    120_000,
                )))
                .redirect(Policy::none())
                .build()?,
            provider: reqwest::Client::builder()
                .timeout(Duration::from_millis(env_ms("PROVIDER_TIMEOUT_MS", 30_000)))
                .redirect(Policy::none())
                .build()?,
            base_url: env::var("API_BASE_URL").unwrap_or_else(|_| "http://localhost:8080".into()),
            token: env::var("INTERNAL_SERVICE_TOKEN")
                .map_err(|_| anyhow!("INTERNAL_SERVICE_TOKEN is not set"))?,
        })
    }

    pub fn provider_http(&self) -> &reqwest::Client {
        &self.provider
    }

    async fn post(&self, path: String, body: Value) -> Result<(StatusCode, Value)> {
        let mut request = self
            .http
            .post(format!("{}{}", self.base_url, path))
            .header("x-service-token", &self.token);

        if let Some(traceparent) = telemetry::current_traceparent() {
            request = request.header("traceparent", traceparent);
        }

        let response = request.json(&body).send().await?;

        let status = response.status();
        telemetry::metrics()
            .api_calls
            .add(1, &[KeyValue::new("status", status.as_u16().to_string())]);
        let body: Value = response.json().await.unwrap_or(Value::Null);

        if status == StatusCode::CONFLICT {
            return Ok((status, body));
        }
        if !status.is_success() {
            return Err(anyhow!("internal api returned {}: {}", status, body));
        }

        Ok((status, body))
    }

    pub async fn claim_step(&self, step_id: &str, attempt: u64) -> Result<Value> {
        let (_, body) = self
            .post(
                format!("/internal/steps/{}/claim", step_id),
                json!({ "attempt": attempt }),
            )
            .await?;
        Ok(body)
    }

    pub async fn report_step(&self, step_id: &str, attempt: u64, outcome: Value) -> Result<Value> {
        let mut body = outcome;
        body["attempt"] = json!(attempt);
        let (_, result) = self
            .post(format!("/internal/steps/{}/result", step_id), body)
            .await?;
        Ok(result)
    }

    pub async fn claim_poll(&self, trigger_id: &str, due_at: &str) -> Result<Value> {
        let (_, body) = self
            .post(
                format!("/internal/triggers/{}/poll/claim", trigger_id),
                json!({ "dueAt": due_at }),
            )
            .await?;
        Ok(body)
    }

    pub async fn submit_poll(&self, trigger_id: &str, outcome: Value) -> Result<Value> {
        let (_, body) = self
            .post(
                format!("/internal/triggers/{}/poll/submit", trigger_id),
                outcome,
            )
            .await?;
        Ok(body)
    }
}
