#!/usr/bin/env python3
"""Export an ONNX model to the deck-swipe graph format (.dsg) run by engine/graph.js.

Layout of a .dsg file (little-endian):
  b"DSG1" | uint32 header_len | header JSON (utf-8) | zero pad to 4 | tensor data
Header: {"inputs": [...], "outputs": [...], "nodes": [{"op", "in", "out", "attrs"}],
         "tensors": {name: {"dims", "type": "f"|"i"|"b", "offset", "length"}}}
Float tensors are stored as float32 (fp16 weights are widened here, so the runtime never
sees fp16), int64 as float64 (all values here are small), bool as uint8.
Constant nodes become stored tensors; tensor-valued attributes (ConstantOfShape value)
are stored too and referenced as {"tensor": name}.

Dev-only tool: needs `pip install onnx numpy`.
    python3 tools/export_graph.py models/en.onnx models/en.dsg
"""
import json
import struct
import sys

import numpy as np
import onnx
from onnx import helper, numpy_helper


def main(src: str, dst: str) -> None:
    m = onnx.load(src)
    g = m.graph
    blobs = []
    tensors = {}
    offset = 0

    def store(name, arr):
        nonlocal offset
        arr = np.asarray(arr)
        if arr.dtype == np.bool_:
            kind, data = "b", arr.astype(np.uint8).tobytes()
        elif np.issubdtype(arr.dtype, np.integer):
            if arr.size and np.abs(arr).max() > 2**53:
                arr = np.clip(arr, -(2**53), 2**53)  # INT64_MAX sentinels in Slice ends
            kind, data = "i", arr.astype("<f8").tobytes()
        else:
            kind, data = "f", arr.astype("<f4").tobytes()
        pad = (-offset) % 8
        blobs.append(b"\0" * pad)
        offset += pad
        tensors[name] = {"dims": list(arr.shape), "type": kind, "offset": offset, "length": int(arr.size)}
        blobs.append(data)
        offset += len(data)

    for init in g.initializer:
        store(init.name, numpy_helper.to_array(init))

    nodes = []
    for n in g.node:
        attrs = {}
        for a in n.attribute:
            v = helper.get_attribute_value(a)
            if isinstance(v, onnx.TensorProto):
                key = f"{n.output[0]}::{a.name}"
                store(key, numpy_helper.to_array(v))
                v = {"tensor": key}
            elif isinstance(v, bytes):
                v = v.decode()
            elif isinstance(v, (list, tuple)):
                v = [x.decode() if isinstance(x, bytes) else x for x in v]
            attrs[a.name] = v
        if n.op_type == "Constant":
            store(n.output[0], numpy_helper.to_array(n.attribute[0].t))
            continue
        nodes.append({"op": n.op_type, "in": list(n.input), "out": list(n.output), "attrs": attrs})

    header = json.dumps(
        {
            "source": src.rsplit("/", 1)[-1],
            "inputs": [i.name for i in g.input],
            "outputs": [o.name for o in g.output],
            "nodes": nodes,
            "tensors": tensors,
        },
        separators=(",", ":"),
    ).encode()
    head = b"DSG1" + struct.pack("<I", len(header)) + header
    head += b"\0" * ((-len(head)) % 8)
    with open(dst, "wb") as f:
        f.write(head)
        f.write(b"".join(blobs))
    ops = sorted({n["op"] for n in nodes})
    print(f"{dst}: {len(nodes)} nodes, {len(tensors)} tensors, {offset} data bytes, ops {ops}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
