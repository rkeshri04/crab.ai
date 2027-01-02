"""Moves a model's top-level weights into a file beside it, so browsers can load them without an extra copy.

The weights don't change. Those inside nested graphs stay: onnxruntime-web can't read them from a separate file.
"""
import os
import sys

import onnx
from onnx.external_data_helper import set_external_data

source, target = sys.argv[1:]
for name in ("encoder_model_q4f16", "decoder_model_merged_q4f16"):
    model = onnx.load(f"{source}/onnx/{name}.onnx")
    data_name = f"{name}.onnx_data"
    offset = 0
    with open(f"{target}/onnx/{data_name}", "wb") as data:
        for tensor in model.graph.initializer:
            if not tensor.HasField("raw_data") or len(tensor.raw_data) < 1024:
                continue
            raw = tensor.raw_data
            padding = -offset % 4096
            data.write(b"\0" * padding + raw)
            offset += padding
            set_external_data(tensor, data_name, offset=offset, length=len(raw))
            tensor.ClearField("raw_data")
            offset += len(raw)
    onnx.save(model, f"{target}/onnx/{name}.onnx")
