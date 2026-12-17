"""Read one local image. No account, credentials or model API in this worker."""

import json
import sys

import cv2
import numpy as np
import onnxruntime
from PIL import Image, ImageOps
from rapidocr import RapidOCR


def recognize(source):
    onnxruntime.disable_telemetry_events()
    cv2.setNumThreads(1)
    # The pinned wheel includes all three ONNX files. Keep inference CPU-only.
    engine = RapidOCR(
        params={
            "Global.log_level": "error",
            "EngineConfig.onnxruntime.intra_op_num_threads": 2,
            "EngineConfig.onnxruntime.inter_op_num_threads": 1,
        }
    )
    with Image.open(source) as image:
        image.thumbnail((2400, 2400))
        image = ImageOps.exif_transpose(image).convert("RGB")
        result = engine(cv2.cvtColor(np.asarray(image), cv2.COLOR_RGB2BGR))
    return [
        text
        for text, score in zip(result.txts or (), result.scores or ())
        if score >= 0.78
    ]


if __name__ == "__main__":
    print(json.dumps(recognize(sys.stdin.buffer)))
