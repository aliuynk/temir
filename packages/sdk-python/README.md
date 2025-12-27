# temir-sdk

Python SDK for the Temir API.

## Install

```bash
pip install temir-sdk
```

## Usage

```python
from temir_sdk import Client

with Client(base_url="https://api.temir.ai", token="...") as client:
    run = client.create_run(
        tenant_id="tenant_...",
        install_id="install_...",
        helper_id="helper_...",
        helper_version="1.0.0",
        source="external_http",
        price_minor=0,
        inputs={"foo": "bar"},
    )
    print(run)
```
