#!/bin/sh
set -eu

kubectl -n surface scale deployment/redis --replicas=0
echo "Redis is stopped. The runner cannot reach the queue."
echo "  kubectl -n surface get pods"
echo "  kubectl -n surface describe pod -l app=runner"
echo "  kubectl -n surface logs -l app=runner --tail=80"
echo "Restore with: kubectl -n surface scale deployment/redis --replicas=1"
