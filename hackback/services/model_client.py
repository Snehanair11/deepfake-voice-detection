# Use this until your teammate gives the real ML model
import random

def send_chunk_to_model(chunk):
    """
    Pretend to send chunk to ML model.
    Returns a dummy prediction.
    """
    label = random.choice(["AI", "Human"])
    confidence = round(random.uniform(0.7, 0.99), 2)
    return {"label": label, "confidence": confidence}

# Real ML model integration (later)
"""
import joblib
MODEL_PATH = "ml_model/model.joblib"
model = joblib.load(MODEL_PATH)

def send_chunk_to_model(chunk):
    prediction = model.predict([chunk])
    confidence = max(model.predict_proba([chunk])[0])
    return {"label": prediction[0], "confidence": confidence}
"""
