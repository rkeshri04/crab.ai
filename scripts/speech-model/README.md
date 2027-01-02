# The on-device speech model

Whisper large-v3-turbo (`q4f16`), from `onnx-community/whisper-large-v3-turbo` on Hugging Face (MIT).
Its weights are moved into separate files so that browsers can load them without an extra copy.
The files go into `.speech-model/`, which git ignores.

## Create the files

Run in zsh from the repository root. Needs Python 3 and about 1.5 GB of disk.

```zsh
mkdir -p .speech-model/source/onnx .speech-model/turbo-q4f16-v1/onnx

base=https://huggingface.co/onnx-community/whisper-large-v3-turbo/resolve/20ccdf3fb3c2a33b7f66a4da0ce50b4b1c2db0c0
files=(config.json generation_config.json preprocessor_config.json tokenizer.json tokenizer_config.json
  onnx/encoder_model_q4f16.onnx onnx/decoder_model_merged_q4f16.onnx)
for f in $files; do curl -fL "$base/$f" -o ".speech-model/source/$f"; done
cp .speech-model/source/*.json .speech-model/turbo-q4f16-v1/

python3 -m venv .speech-model/venv
.speech-model/venv/bin/pip install onnx==1.24.0
.speech-model/venv/bin/python scripts/speech-model/split.py .speech-model/source .speech-model/turbo-q4f16-v1
node scripts/speech-model/manifest.mjs
```

The four files in `onnx/` must have these sizes in bytes. Any other size means something went wrong.

| File | Size |
| --- | --- |
| `encoder_model_q4f16.onnx` | 485,112 |
| `encoder_model_q4f16.onnx_data` | 370,006,528 |
| `decoder_model_merged_q4f16.onnx` | 7,812,927 |
| `decoder_model_merged_q4f16.onnx_data` | 185,788,928 |

## Use them locally

```zsh
node scripts/speech-model/serve.mjs   # http://127.0.0.1:4520
```

and set `NEXT_PUBLIC_SPEECH_MODEL_URL=http://127.0.0.1:4520` in `.env`.
