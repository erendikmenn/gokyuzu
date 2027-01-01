#!/bin/bash
# Puts this version of the room server on its machine (docs/arch/online-server.md). The rooms open now end: do it while they are empty.
#   tools/online/deploy.sh [--even-with-players]
# AWS_PROFILE has to be set. The bucket and the host come from Terraform's outputs and from ~/.config/gokyuzu/online.tfvars.
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${AWS_PROFILE:?set AWS_PROFILE}"
TF=infra/online/terraform; VARS=~/.config/gokyuzu/online.tfvars
HOST=$(sed -n 's/^host *= *"\(.*\)"/\1/p' "$VARS"); REGION=$(sed -n 's/^region *= *"\(.*\)"/\1/p' "$VARS"); REGION=${REGION:-eu-central-1}
BUCKET=$(terraform -chdir=$TF output -raw bucket); GROUP=$(terraform -chdir=$TF output -raw group)
if [ "${1:-}" != --even-with-players ]; then
  ROOMS=$(curl -sf -m 8 "https://$HOST/health" | sed -n 's/.*"rooms":\([0-9]*\).*/\1/p' || true)
  [ -n "$ROOMS" ] || { echo "https://$HOST/health gives no answer, so who is flying is not known: --even-with-players to go on"; exit 1; }
  [ "$ROOMS" = 0 ] || { echo "$ROOMS rooms are open: later, or --even-with-players"; exit 1; }
fi
OUT=$(mktemp -d); trap 'rm -r "$OUT"' EXIT
node infra/online/build.mjs "$OUT/server.mjs"
OLD=
if aws s3api head-object --bucket "$BUCKET" --key releases/server.mjs --region "$REGION" >/dev/null 2>&1; then
  OLD=releases/old/$(date -u +%Y%m%d-%H%M%S).mjs; aws s3 cp "s3://$BUCKET/releases/server.mjs" "s3://$BUCKET/$OLD" --region "$REGION" --only-show-errors
fi
# (a new machine takes what is in the store: a version that does not answer may not stay there)
failed() {
  [ -z "$OLD" ] || { aws s3 cp "s3://$BUCKET/$OLD" "s3://$BUCKET/releases/server.mjs" --region "$REGION" --only-show-errors; echo "the version before is in the store again"; }
  exit 1
}
aws s3 cp "$OUT/server.mjs" "s3://$BUCKET/releases/server.mjs" --region "$REGION" --only-show-errors
ID=$(aws autoscaling describe-auto-scaling-groups --region "$REGION" --auto-scaling-group-names "$GROUP" --query 'AutoScalingGroups[0].Instances[?LifecycleState==`InService`]|[0].InstanceId' --output text)
[ "$ID" != None ] || { echo "no machine is running: the next one starts with this version"; exit 0; }
CMD=$(aws ssm send-command --region "$REGION" --instance-ids "$ID" --document-name AWS-RunShellScript --parameters "commands=[\"/usr/local/bin/online-update\"]" --query Command.CommandId --output text) || failed
aws ssm wait command-executed --region "$REGION" --command-id "$CMD" --instance-id "$ID" || { aws ssm get-command-invocation --region "$REGION" --command-id "$CMD" --instance-id "$ID" --query StandardErrorContent --output text || true; failed; }
for _ in $(seq 20); do curl -sf -m 5 "https://$HOST/health" && { echo; exit 0; }; sleep 2; done
echo "it does not answer at https://$HOST/health from here"; exit 1
