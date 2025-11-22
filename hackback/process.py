import os
from pathlib import Path
import numpy as np
import librosa
import soundfile as sf
import noisereduce as nr
from pydub import AudioSegment
from pydub.silence import split_on_silence

# ---------------------------
# ✅ FFmpeg Setup for Pydub
# ---------------------------
ffmpeg_dir = r"C:\Users\sneha\Downloads\ffmpeg-master-latest-win64-gpl-shared\ffmpeg-master-latest-win64-gpl-shared\bin"
os.environ["PATH"] += os.pathsep + ffmpeg_dir
ffmpeg_path = os.path.join(ffmpeg_dir, "ffmpeg.exe")
if not os.path.isfile(ffmpeg_path):
    raise FileNotFoundError(f"ffmpeg not found at {ffmpeg_path}. Check installation.")
AudioSegment.converter = ffmpeg_path

# ------------------------------------------
# 1️⃣ Load audio + resample
# ------------------------------------------
def load_audio(path, sr=16000):
    print(f"[Checkpoint] Loading audio from {path}")
    audio, original_sr = librosa.load(path, sr=None, mono=True)
    print(f"[Checkpoint] Original sample rate: {original_sr}, Target sample rate: {sr}")
    if original_sr != sr:
        audio = librosa.resample(audio, orig_sr=original_sr, target_sr=sr)
        print(f"[Checkpoint] Audio resampled to {sr} Hz")
    return audio, sr

# ------------------------------------------
# 2️⃣ Noise reduction
# ------------------------------------------
def denoise(audio, sr):
    print("[Checkpoint] Applying noise reduction")
    return nr.reduce_noise(y=audio, sr=sr)

# ------------------------------------------
# 3️⃣ Normalize
# ------------------------------------------
def normalize(audio):
    print("[Checkpoint] Normalizing audio")
    return librosa.util.normalize(audio)

# ------------------------------------------
# 4️⃣ Remove silence
# ------------------------------------------
def remove_silence(audio, sr):
    print("[Checkpoint] Removing silence")
    temp_file = "temp.wav"
    sf.write(temp_file, audio, sr)

    sound = AudioSegment.from_file(temp_file)
    sound = sound.set_channels(1)

    chunks = split_on_silence(
        sound,
        min_silence_len=250,
        silence_thresh=sound.dBFS - 16,
        keep_silence=50
    )

    if not chunks:
        print("[Checkpoint] No silence detected, returning original audio")
        return audio, sr

    combined = AudioSegment.empty()
    for c in chunks:
        combined += c

    samples = np.array(combined.get_array_of_samples()).astype(np.float32)
    samples = samples / (2**15)
    print(f"[Checkpoint] Silence removed, {len(chunks)} segments combined")
    return samples, sr

# ------------------------------------------
# 5️⃣ Split into fixed-length chunks
# ------------------------------------------
def split_chunks(audio, sr, seconds=5):
    print(f"[Checkpoint] Splitting audio into {seconds}s chunks")
    chunk_len = seconds * sr
    chunks = []
    for i in range(0, len(audio), chunk_len):
        chunk = audio[i:i + chunk_len]
        if len(chunk) >= 0.5 * chunk_len:
            chunks.append(chunk)
    print(f"[Checkpoint] Total chunks created: {len(chunks)}")
    return chunks

# ------------------------------------------
# 6️⃣ Main pipeline
# ------------------------------------------
def run_pipeline(input_path, chunk_seconds=4):
    try:
        audio, sr = load_audio(input_path)
        audio = denoise(audio, sr)
        audio = normalize(audio)
        audio, sr = remove_silence(audio, sr)
        chunks = split_chunks(audio, sr, seconds=chunk_seconds)

        # Save chunks to disk
        os.makedirs("chunks", exist_ok=True)
        output_files = []
        for i, c in enumerate(chunks):
            filename = f"chunks/chunk_{i+1}.wav"
            sf.write(filename, c, sr)
            output_files.append(filename)
            print(f"[Checkpoint] Chunk saved: {filename}")

        print("[Checkpoint] Pipeline complete")
        return output_files

    except Exception as e:
        print(f"[ERROR] run_pipeline failed: {e}")
        raise
