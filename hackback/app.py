from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import io, os, requests
from database.db import save_result
from utils.aggregator import aggregate_results
from process import run_pipeline  # Your preprocessing pipeline

# -----------------------------
# ML URL (friend's laptop, make sure port is accessible)
# -----------------------------
ML_URL = "http://10.236.18.10:5000/predict"

# -----------------------------
# Toggle Mock Mode
# -----------------------------
USE_MOCK = False  # True for testing without ML

# -----------------------------
# FastAPI setup
# -----------------------------
app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5500"],  # your frontend
    allow_methods=["*"],
    allow_headers=["*"],
    allow_credentials=True,
)

# -----------------------------
# Send chunk to ML model
# -----------------------------
def send_chunk_to_model(chunk_bytes, chunk_index=0):
    if USE_MOCK:
        mock_labels = ["speech", "noise", "music"]
        label = mock_labels[chunk_index % len(mock_labels)]
        confidence = round(0.6 + 0.3 * (chunk_index % len(mock_labels)), 2)
        print(f"[Mock] Chunk {chunk_index}: {label}, confidence {confidence}")
        return {"label": label, "confidence": confidence, "chunk_index": chunk_index}

    try:
        print(f"[Checkpoint] Sending chunk {chunk_index} ({len(chunk_bytes)} bytes) to ML model...")
        files = {"file": ("chunk.wav", chunk_bytes, "audio/wav")}  # send raw bytes with content type
        response = requests.post(ML_URL, files=files, timeout=30)
        response.raise_for_status()
        res_json = response.json()
        print(f"[Checkpoint] Chunk {chunk_index} ML response: {res_json}")
        return res_json
    except Exception as e:
        print(f"[Error] ML request failed for chunk {chunk_index}: {str(e)}")
        return {
            "label": "Error",
            "confidence": 0.0,
            "chunk_index": chunk_index,
            "error": str(e),
        }

# -----------------------------
# Root endpoint
# -----------------------------
@app.get("/")
def root():
    return {"message": "Backend running!"}

# -----------------------------
# Test ML connectivity
# -----------------------------
@app.get("/test-ml-connection")
def test_ml():
    try:
        dummy_chunk = b"dummy audio bytes"
        result = send_chunk_to_model(dummy_chunk)
        return {"status": "ML reachable", "response_preview": result}
    except Exception as e:
        return {"status": "ML NOT reachable", "error": str(e)}

# -----------------------------
# Receive audio and process
# -----------------------------
@app.post("/receive-preprocessed")
async def receive_preprocessed(file: UploadFile = File(...)):
    allowed_extensions = (".wav", ".mp3", ".webm", ".ogg", ".m4a", ".flac", ".aac")
    if not file.filename.lower().endswith(allowed_extensions):
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported audio format. Allowed: {allowed_extensions}",
        )

    try:
        # -----------------------------
        # 1️⃣ Save uploaded audio temporarily
        # -----------------------------
        audio_bytes = await file.read()
        if not audio_bytes:
            raise HTTPException(status_code=400, detail="Empty file received.")

        os.makedirs("uploads", exist_ok=True)
        temp_audio_path = os.path.join("uploads", file.filename)
        with open(temp_audio_path, "wb") as f:
            f.write(audio_bytes)
        print(f"[Checkpoint] Audio saved: {file.filename} ({len(audio_bytes)} bytes)")

        # -----------------------------
        # 2️⃣ Run preprocessing pipeline
        # -----------------------------
        print("[Checkpoint] Running preprocessing pipeline...")
        chunk_paths = run_pipeline(temp_audio_path)
        print(f"[Checkpoint] Pipeline complete, {len(chunk_paths)} chunks generated")

        # Log all chunks for debugging
        for i, path in enumerate(chunk_paths):
            size = os.path.getsize(path)
            print(f"[Checkpoint] Chunk {i}: path={path}, size={size} bytes")

        # -----------------------------
        # 3️⃣ Send chunks to ML model
        # -----------------------------
        chunk_results = []
        for idx, path in enumerate(chunk_paths):
            with open(path, "rb") as f:
                chunk_bytes = f.read()
            print(f"[Checkpoint] Sending chunk {idx} to ML...")
            result = send_chunk_to_model(chunk_bytes, idx)
            chunk_results.append(result)
            print(f"[Checkpoint] Chunk {idx} processed: {result.get('label')}, confidence={result.get('confidence')}")

        # -----------------------------
        # 4️⃣ Aggregate results and save to MongoDB
        # -----------------------------
        final_result = aggregate_results(chunk_results)
        try:
            save_result({
                "audio_filename": file.filename,
                "chunks": chunk_results,
                "final_label": final_result.get("final_label", "Unknown"),
                "final_confidence": final_result.get("final_confidence", 0.0),
            })
            print("[Checkpoint] Results saved to MongoDB")
        except Exception as e:
            print(f"[Warning] Failed to save in MongoDB: {e}")

        # -----------------------------
        # 5️⃣ Return final results to frontend
        # -----------------------------
        print("[Checkpoint] Returning final results to frontend")
        return final_result

    except HTTPException as he:
        raise he
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Unexpected error: {str(e)}")
