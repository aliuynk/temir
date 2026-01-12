# GitOps (FluxCD) + Secrets (SOPS) for Temir on K3s

**Status**: Recommended (production-grade)  
**Audience**: Platform / Infrastructure  

This document describes a production-grade GitOps setup for Temir using:

- **FluxCD** for continuous reconciliation from Git → cluster
- **SOPS (age)** for encrypting Kubernetes secrets at rest in Git

It is intentionally compatible with the existing Helm chart in `infra/helm/`.

---

## Why this setup

- Eliminates “kubectl drift”: cluster state continuously converges to Git state.
- Makes rebuilds and disaster recovery repeatable: rebootstrap Flux → cluster converges.
- Keeps secrets out of plaintext Git while still enabling GitOps.

---

## Source-of-truth layout (recommended)

Keep Helm chart code and GitOps “cluster wiring” separate:

```
infra/helm/                       # Helm chart (Temir platform)
clusters/
  production/
    kustomization.yaml            # Flux Kustomization entrypoint
    temir/
      namespace.yaml              # temir-production namespace (if you want it managed by GitOps)
      helmrelease.yaml            # HelmRelease for infra/helm
      values.yaml                 # Non-secret Helm values (optional override)
      secrets.sops.yaml           # Encrypted Secrets (SOPS)
```

Notes:

- `infra/helm/values-production.yaml` can remain the canonical override file. You can reference it by inlining values into `HelmRelease`, or by duplicating the needed subset in `clusters/production/temir/values.yaml`.
- Keep runner namespace resources (`temir-runners`) enabled in Helm. It’s part of your production safety model.

---

## Bootstrap FluxCD

1) Install Flux CLI locally.

2) Bootstrap Flux into the cluster (choose **one**):

- Bootstrap from GitHub (typical):
  - `flux bootstrap github --owner <org> --repository <repo> --branch main --path clusters/production`

- Bootstrap from a generic Git repo:
  - `flux bootstrap git --url <git-ssh-url> --branch main --path clusters/production`

Hard requirement: Flux must be able to read the repo and reconcile manifests from `clusters/production/`.

---

## Configure SOPS (age) for encrypted secrets

1) Create an `age` keypair (store the private key securely; treat it like root credentials).

2) Create the Flux SOPS decryption secret in the cluster:

- Namespace: `flux-system`
- Secret name (recommended): `sops-age`
- Key: `age.agekey`

3) Add a `.sops.yaml` to your repo (recommended) that:

- Encrypts only intended secret files (e.g. `*.sops.yaml`)
- Uses the `age` public key

4) Encrypt secrets:

- Create plaintext Secret YAML locally
- Encrypt with `sops` → commit only the encrypted file (`secrets.sops.yaml`)

Flux will decrypt at reconcile time using the in-cluster age private key.

---

## HelmRelease (Temir)

Use a Flux `HelmRelease` to install/upgrade the platform from `infra/helm/`.

Production-grade recommendations:

- Use `--atomic`-equivalent behavior (`spec.install.remediation`, `spec.upgrade.remediation`) to avoid partial rollouts.
- Pin `values` explicitly for production (avoid “drift by default values”).
- Keep `runners` namespace quotas/limits and `MAX_CONCURRENT_JOBS` aligned (capacity/backpressure).

Image updates (choose one):

- MVP: keep `global.imageTag` pinned to a specific SHA by committing the tag in Git (simple + auditable).
- Later: enable Flux image automation (ImageRepository/ImagePolicy/ImageUpdateAutomation) if you want hands-off promotions.

---

## Secrets strategy (what goes where)

**Kubernetes Secrets (SOPS-encrypted in Git)**

- `temir-api-secrets`
- `temir-database-secrets` (Supabase URLs, SSL required)
- `temir-external-secrets` (Upstash, Stripe, Slack, S3)
- `temir-web-secrets`
- `temir-temporal-worker-secrets`
- `temir-proxy-secrets`

**Non-secret config (in Git, plaintext)**

- Helm values (`infra/helm/values-production.yaml` or `clusters/production/temir/values.yaml`)
- Ingress hosts, feature flags, scaling knobs

**Never store in Git (even encrypted), if avoidable**

- Break-glass credentials (root provider keys), unless you have a strict key lifecycle + audit story.

---

## DR posture with GitOps

With Flux+SOPS in place, restoring the cluster becomes:

1) Recreate Hetzner servers + reinstall K3s
2) Reinstall/restore Flux
3) Flux reconciles: namespaces → chart → workloads → secrets
4) Validate connectivity to managed services (Supabase, Temporal Cloud, Upstash)

Your RTO is dominated by infra provisioning + DNS cutover; your RPO is dominated by managed DB/queue retention and your object storage policies.

