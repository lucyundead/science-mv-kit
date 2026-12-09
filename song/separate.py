"""Split a song into vocals, drums, bass and other with Demucs (htdemucs), for resync.py.

  separate.py SONG.wav OUT_DIR

The weights are the official htdemucs file (955717e8-8726e21a.th) in $TORCH_HOME/hub/checkpoints.
"""
import os
import sys
import types

import numpy as np
import soundfile as sf
import torch
from scipy.signal import resample_poly

sys.modules.setdefault("torchaudio", types.ModuleType("torchaudio"))  # imported by openunmix.utils, never called here
from demucs.apply import apply_model  # noqa: E402
from demucs.pretrained import get_model  # noqa: E402


def main():
    song, out = sys.argv[1], sys.argv[2]
    model = get_model("htdemucs").eval()
    x, fs = sf.read(song, always_2d=True)
    if x.shape[1] == 1:
        x = np.repeat(x, 2, 1)
    y = resample_poly(x, model.samplerate, fs, axis=0) if fs != model.samplerate else x
    wav = torch.from_numpy(y.T.astype(np.float32))
    ref = wav.mean(0)
    wav = (wav - ref.mean()) / ref.std()
    torch.set_num_threads(os.cpu_count() or 4)
    with torch.inference_mode():
        src = apply_model(model, wav[None], shifts=1, split=True, overlap=0.25, progress=True)[0]
    src = src * ref.std() + ref.mean()
    os.makedirs(out, exist_ok=True)
    for name, s in zip(model.sources, src):
        z = s.numpy().T
        z = resample_poly(z, fs, model.samplerate, axis=0) if fs != model.samplerate else z
        sf.write(os.path.join(out, f"{name}.wav"), z[: len(x)], fs, subtype="FLOAT")
        print(name, f"rms {np.sqrt(np.mean(z ** 2)):.4f}")


if __name__ == "__main__":
    main()
