from pymongo import MongoClient
from datetime import datetime
import os

# Replace with your MongoDB URL
MONGO_URL = os.getenv("MONGO_URL", "mongodb+srv://snehasnair1149:EbHrylGWLOYaNfyL@cluster0.xysjr.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0")
client = MongoClient(MONGO_URL)
db = client["voice_detection"]
collection = db["results"]

def save_result(data: dict):
    """
    Save prediction data into MongoDB
    """
    data["timestamp"] = datetime.utcnow()
    collection.insert_one(data)
