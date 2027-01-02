"""Writes a copy of a clip (16 kHz mono f32le) with echo and noise added: noisy.py <clear> <noisy>. Needs numpy."""
import sys

import numpy as np

source, target = sys.argv[1:]
random, rate = np.random.default_rng(7), 16000
clear = np.fromfile(source, dtype=np.float32)
n = int(rate * 0.8)
echo = random.standard_normal(n) * 10 ** (-3 * (np.arange(n) / rate) / 0.8)
echo[: int(0.005 * rate)] = 0
echo *= 10 ** (3 / 20) / np.sqrt((echo**2).sum())
echo[0] = 1
size = len(clear) + n
heard = np.fft.irfft(np.fft.rfft(clear, size) * np.fft.rfft(echo, size), size)[: len(clear)]
noise = np.fft.rfft(random.standard_normal(len(clear)))
noise /= np.sqrt(np.maximum(np.fft.rfftfreq(len(clear), 1 / rate), 60))
noise = np.fft.irfft(noise, len(clear))
energy = (heard[: len(heard) // 1600 * 1600].reshape(-1, 1600) ** 2).mean(1)
speech = np.sqrt(energy[energy > np.median(energy) * 0.3].mean())
mixed = heard + noise / noise.std() * speech * 10 ** (-10 / 20)
(mixed / np.abs(mixed).max() * 0.5).astype(np.float32).tofile(target)
