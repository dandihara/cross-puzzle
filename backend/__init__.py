"""PLAYPOP API and offline puzzle tools."""
import mimetypes

# Windows registry MIME tables can classify WebP as application/octet-stream.
mimetypes.add_type('image/webp', '.webp')
