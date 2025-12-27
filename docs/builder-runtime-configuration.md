# Builder Runtime Configuration Guide

**Status**: Active  
**Owner**: Platform / Builder Experience

This document describes how builders configure the runtime execution for their helpers, focusing on L1 external webhook integration.

---

## Table of Contents

1. [Overview](#overview)
2. [Execution Levels](#execution-levels)
3. [L1 External Webhook Configuration](#l1-external-webhook-configuration)
4. [Builder Wizard UI](#builder-wizard-ui)
5. [Request/Response Format](#requestresponse-format)
6. [Security](#security)
7. [Best Practices](#best-practices)
8. [Troubleshooting](#troubleshooting)

---

## Overview

Every helper needs a runtime configuration that specifies **how and where** the helper executes. Temir supports three execution levels:

| Level  | Name              | Description                                                                 | Status                         |
| ------ | ----------------- | --------------------------------------------------------------------------- | ------------------------------ |
| **L1** | External Webhook  | Delegate execution to an external service (n8n, Make, Zapier, OpenAI, etc.) | ✅ Available                   |
| **L2** | Native Container  | Run a Docker container on platform-managed Kubernetes                       | ✅ Available (platform-hosted) |
| **L3** | Trusted Container | Hardware-attested container execution with TPM/SGX verification             | 🔜 Coming Soon                 |

---

## Execution Levels

### L1 – External Webhook

**Use when:**

- You have an existing n8n, Make, or Zapier workflow
- You want to integrate with OpenAI, Anthropic, or other AI APIs
- You have a custom webhook endpoint

**How it works:**

```
User triggers run → Temir API → Temporal Worker → Your Webhook → Response
```

The Temporal worker makes a direct HTTP POST to your configured webhook URL. No intermediate Host Agent is involved for L1 execution.

### L2 – Native Container

**Use when:**

- You need a custom execution environment (Playwright, headless browsers, etc.)
- You want more control over the runtime
- You have specific dependency requirements

**How it works:**

```
User triggers run → Temir API → Temporal Worker → Host Controller → K8s Job → Your Container
```

**Container contract (L2):**

- The platform injects:
  - `TEMIR_RUN_TOKEN` (JWT; use for Tool Proxy calls)
  - `TEMIR_TOOL_PROXY_URL` (HTTP proxy `/invoke` endpoint)
  - `TEMIR_INPUTS` (JSON string; same content is also mounted at `/temir/inputs`)
- To complete successfully, the container must emit **structured outputs** using the Runner Output Contract documented in `docs/native-execution.md`.

### L3 – Trusted Container (Coming Soon)

**Use when:**

- You process sensitive data requiring compliance
- You need cryptographic proof of execution
- Audit trails are required

---

## L1 External Webhook Configuration

### Manifest Schema

In your helper manifest, configure `host_requirements`:

```yaml
host_requirements:
  level: 'L1'
  webhook:
    url: 'https://your-n8n.example.com/webhook/workflow-id'
    timeout_ms: 30000
    hmac_secret_ref: 'my-hmac-secret' # Optional: reference to secret store
    headers: # Optional: custom headers
      X-Custom-Header: 'value'
```

### Configuration Options

| Field             | Type   | Required | Default | Description                               |
| ----------------- | ------ | -------- | ------- | ----------------------------------------- |
| `url`             | string | ✅ Yes   | -       | HTTPS webhook endpoint URL                |
| `timeout_ms`      | number | No       | 30000   | Request timeout in milliseconds (1s–5min) |
| `hmac_secret_ref` | string | No       | -       | Reference to HMAC secret in secrets store |
| `headers`         | object | No       | -       | Custom headers to include in requests     |

### Supported Webhook Services

| Service               | Example URL Pattern                                |
| --------------------- | -------------------------------------------------- |
| **n8n**               | `https://your-n8n.example.com/webhook/workflow-id` |
| **Make (Integromat)** | `https://hook.make.com/xxx`                        |
| **Zapier**            | `https://hooks.zapier.com/hooks/catch/xxx/xxx/`    |
| **OpenAI**            | `https://api.openai.com/v1/assistants/xxx/runs`    |
| **Custom**            | Any HTTPS endpoint                                 |

---

## Builder Wizard UI

The Builder Wizard includes a **Runtime** step where you configure execution:

### Step 1: Select Execution Level

Choose from:

- **L1 External Webhook** (Available)
- **L2 Native Container** (Available)
- **L3 Trusted Container** (Coming Soon)

### Step 2: Configure Webhook (L1)

1. **Enter Webhook URL**
   - Must be HTTPS for production
   - HTTP only allowed for localhost development
   - Use the quick templates for common services

2. **Set Request Timeout**
   - 10 seconds – Fast operations
   - 30 seconds – Standard (recommended)
   - 1 minute – Complex operations
   - 2 minutes – Heavy processing
   - 5 minutes – Maximum allowed

3. **Enable HMAC Signing (Optional)**
   - Toggle on if your webhook verifies request signatures
   - Enter the secret reference name (e.g., `my-webhook-hmac-secret`)
   - The actual secret value is stored in your tenant's secrets management

4. **Advanced: Custom Headers**
   - Add custom headers if your webhook requires authentication
   - Format: `Header-Name: value` (one per line)

---

## Request/Response Format

### Request Payload

When a run is triggered, Temir POSTs to your webhook:

```json
{
  "helper": {
    "id": "your-helper-id",
    "version": "0.1.0"
  },
  "run_id": "run_abc123def456...",
  "install_id": "inst_xyz789...",
  "tenant_id": "tenant_...",
  "surface": "api",
  "inputs": {
    "prompt": "User's input value",
    "file": {
      "hash": "sha256:abc...",
      "presigned_url": "https://..."
    }
  },
  "metadata": {}
}
```

### Request Headers

| Header               | Description                          |
| -------------------- | ------------------------------------ |
| `Content-Type`       | `application/json`                   |
| `X-Temir-Run-Id`     | Unique run identifier                |
| `X-Temir-Install-Id` | Installation identifier              |
| `X-Temir-Helper-Id`  | Helper identifier                    |
| `X-Temir-Run-Token`  | JWT token for authorization          |
| `X-Temir-Deadline`   | ISO timestamp when request times out |
| `X-Temir-Signature`  | HMAC-SHA256 signature (if enabled)   |
| `Idempotency-Key`    | Unique key for idempotent processing |

### Expected Response

Your webhook should return JSON:

```json
{
  "status": "ok",
  "outputs": {
    "result": "The processed result",
    "confidence": 0.95
  }
}
```

Or for errors:

```json
{
  "status": "error",
  "error": {
    "code": "PROCESSING_FAILED",
    "message": "Failed to process the request"
  }
}
```

### Response Fields

| Field           | Type                | Required        | Description                                    |
| --------------- | ------------------- | --------------- | ---------------------------------------------- |
| `status`        | `"ok"` \| `"error"` | ✅ Yes          | Execution result                               |
| `outputs`       | object              | If status=ok    | Output values matching manifest outputs        |
| `error.code`    | string              | If status=error | Error code for categorization                  |
| `error.message` | string              | If status=error | Human-readable error message                   |
| `executionId`   | string              | No              | External execution ID (e.g., n8n execution ID) |
| `summary`       | string              | No              | Brief summary of what was done                 |

---

## Security

### HMAC Request Signing

When HMAC is enabled, requests include a signature header:

```
X-Temir-Signature: sha256=abc123def...
```

**Verification in your webhook:**

```javascript
const crypto = require('crypto');

function verifySignature(body, signature, secret) {
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`;

  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}
```

### Run Token Validation

The `X-Temir-Run-Token` header contains a signed JWT that your webhook can optionally verify:

1. Fetch JWKS from Temir API: `GET /v1/internal/keys/jwks`
2. Verify the JWT signature
3. Check claims: `iss`, `exp`, `helper_id`, `tenant_id`

### Best Practices

1. **Always use HTTPS** for production webhooks
2. **Enable HMAC signing** to verify request authenticity
3. **Validate Run Token** for sensitive operations
4. **Set appropriate timeouts** based on your workflow complexity
5. **Implement idempotency** using the `Idempotency-Key` header

---

## Best Practices

### n8n Integration

1. Create a new n8n workflow with a **Webhook** trigger node
2. Set the authentication to **Header Auth** if you want to verify the Run Token
3. Process the `inputs` from the webhook body
4. Return a JSON response with `status` and `outputs`

```javascript
// n8n Function node example
return {
  status: 'ok',
  outputs: {
    result: $input.first().json.processed_data,
  },
};
```

### Error Handling

- Return `status: "error"` for expected failures
- Use descriptive error codes (`RATE_LIMIT`, `INVALID_INPUT`, `PROCESSING_FAILED`)
- Temir will record the error in the receipt

### Performance

- Keep webhook execution under 30 seconds when possible
- For long-running tasks, consider breaking into smaller steps
- Use the 5-minute maximum only for genuinely complex operations

---

## Troubleshooting

### Common Issues

| Issue                           | Cause                         | Solution                                     |
| ------------------------------- | ----------------------------- | -------------------------------------------- |
| "Webhook timeout"               | Processing takes too long     | Increase `timeout_ms` or optimize workflow   |
| "HMAC signature mismatch"       | Wrong secret or body mutation | Verify secret and ensure body isn't modified |
| "Invalid URL format"            | Non-HTTPS URL                 | Use HTTPS or add localhost exception         |
| "Webhook returned error status" | HTTP 4xx/5xx                  | Check webhook logs for details               |

### Debugging

1. **Check run events**: View the run detail page for error messages
2. **View receipt**: The receipt includes execution details and errors
3. **Webhook logs**: Check your n8n/Make/custom service logs
4. **Test locally**: Use the local development setup with n8n-mock

---

## Changelog

| Date       | Change                                     |
| ---------- | ------------------------------------------ |
| 2024-12-06 | Initial L1 External Webhook implementation |
| -          | Builder Wizard "Runtime" step added        |
| -          | HMAC signing support                       |
| -          | Custom headers support                     |
