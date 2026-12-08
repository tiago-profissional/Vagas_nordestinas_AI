from datetime import datetime
from typing import Literal
from pydantic import BaseModel

class EmbeddingResponse(BaseModel):
    target_id: int 
    target_type: Literal["candidate", "job"]
    model: str
    version: str 
    content_hash: str
    cached: bool
    created_at: datetime
    
