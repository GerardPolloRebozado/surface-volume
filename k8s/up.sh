#!/bin/sh
set -eu

root=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
tag="${IMAGE_TAG:-production}"
case "$tag" in
  *[!A-Za-z0-9._-]*)
    echo "IMAGE_TAG must be a single image tag" >&2
    exit 1
    ;;
esac

if ! kind get clusters | grep -qx surface; then
  kind create cluster --name surface --config "$root/kind-config.yaml"
fi
kubectl config use-context kind-surface

if ! kubectl get namespace ingress-nginx >/dev/null 2>&1; then
  kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/controller-v1.11.3/deploy/static/provider/kind/deploy.yaml
fi
kubectl -n ingress-nginx rollout status deployment/ingress-nginx-controller --timeout=180s

work=$(mktemp -d)
mkdir -p "$work/k8s"
cp -R "$root/." "$work/k8s"
python3 - "$work/k8s/kustomization.yaml" "$tag" <<'PY'
import pathlib, sys
path, tag = sys.argv[1:]
file = pathlib.Path(path)
file.write_text(file.read_text().replace("newTag: production", f"newTag: {tag}"))
PY
kubectl apply -k "$work/k8s"
kubectl -n surface rollout status deployment/postgres --timeout=180s
kubectl -n surface rollout status deployment/redis --timeout=180s
kubectl -n surface rollout status deployment/backend --timeout=300s
kubectl -n surface rollout status deployment/web --timeout=180s
kubectl -n surface rollout status deployment/runner --timeout=180s

echo "Web (Ingress): http://localhost:8090"
echo "API:           http://localhost:8080/health"
