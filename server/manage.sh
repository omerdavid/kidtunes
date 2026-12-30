#!/usr/bin/env bash
# Run in Google Cloud Shell to create everything and put the server online. Safe to repeat:
#   bash server/manage.sh
# To replace a lost manager code:
#   bash server/manage.sh new-code
set -euo pipefail
cd "$(dirname "$0")"
PROJECT=${PROJECT:-kidtunes-519312}
REGION=${REGION:-me-west1}
ORIGINS=${ORIGINS:-https://omerdavid.github.io,http://localhost:5173}
SERVER_SA="kidtunes-server@$PROJECT.iam.gserviceaccount.com"
BUCKET=${BUCKET:-$PROJECT-main-list}
BUILD_SA="kidtunes-builder@$PROJECT.iam.gserviceaccount.com"
export CLOUDSDK_CORE_PROJECT=$PROJECT CLOUDSDK_CORE_DISABLE_PROMPTS=1

say() { printf '\n== %s\n' "$*"; }
retry() { local i; for i in 1 2 3 4 5 6; do "$@" && return; sleep 5; done; return 1; }
has_secret() { gcloud secrets describe "$1" >/dev/null 2>&1; }
make_code() { # Only the hash is stored.
  local both; both=$(node -e 'import("./app.js").then(m => { const c = m.newCode(); console.log(c + " " + m.hashCode(c)); })')
  CODE=${both% *}
  has_secret manager-hash || gcloud secrets create manager-hash >/dev/null
  printf '%s' "${both#* }" | gcloud secrets versions add manager-hash --data-file=- >/dev/null
}

setup() {
  say "Google account: $(gcloud config get-value account 2>/dev/null) | project: $PROJECT"
  say "Turning on the Google services"
  gcloud services enable youtube.googleapis.com secretmanager.googleapis.com run.googleapis.com \
    cloudbuild.googleapis.com artifactregistry.googleapis.com apikeys.googleapis.com iam.googleapis.com

  say "Creating the service accounts"
  for name in kidtunes-server kidtunes-builder; do
    gcloud iam service-accounts describe "$name@$PROJECT.iam.gserviceaccount.com" >/dev/null 2>&1 ||
      gcloud iam service-accounts create "$name"
  done
  retry gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$BUILD_SA" \
    --role=roles/run.builder --condition=None >/dev/null

  if ! has_secret youtube-api-key; then
    say "Creating the YouTube key straight into Secret Manager (it is never shown)"
    find_key() { gcloud services api-keys list --filter="displayName='KidTunes server'" --format="value(name)" | head -n 1; }
    [ -n "$(find_key)" ] || gcloud services api-keys create --display-name="KidTunes server" \
      --api-target=service=youtube.googleapis.com >/dev/null 2>&1
    local value; value=$(gcloud services api-keys get-key-string "$(find_key)" --format="value(keyString)")
    [ -n "$value" ] || { echo "Could not create the YouTube key."; exit 1; }
    printf '%s' "$value" | gcloud secrets create youtube-api-key --data-file=-
  fi
  if [ "${1:-}" = new-code ] || ! has_secret manager-hash; then make_code; fi
  for secret in youtube-api-key manager-hash; do
    retry gcloud secrets add-iam-policy-binding "$secret" --member="serviceAccount:$SERVER_SA" \
      --role=roles/secretmanager.secretAccessor >/dev/null
  done

  say "Creating the place for the main list"
  gcloud storage buckets describe "gs://$BUCKET" >/dev/null 2>&1 ||
    gcloud storage buckets create "gs://$BUCKET" --location "$REGION" --uniform-bucket-level-access --public-access-prevention
  retry gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member="serviceAccount:$SERVER_SA" \
    --role=roles/storage.objectUser >/dev/null

  say "Putting the server online (a few minutes)"
  gcloud run deploy kidtunes --source . --region "$REGION" --allow-unauthenticated \
    --service-account "$SERVER_SA" --build-service-account "projects/$PROJECT/serviceAccounts/$BUILD_SA" \
    --max-instances 1 --memory 256Mi \
    --set-env-vars "^@^ALLOWED_ORIGINS=$ORIGINS@BUCKET=$BUCKET" \
    --set-secrets "YOUTUBE_API_KEY=youtube-api-key:latest,MANAGER_HASH=manager-hash:latest"
  say "Server address (not a secret):"
  gcloud run services describe kidtunes --region "$REGION" --format="value(status.url)"
  if [ -n "${CODE:-}" ]; then
    say "Your manager code. Save it now, it cannot be shown again. Never share it:"
    echo "$CODE"
  fi
}

setup "$@"
