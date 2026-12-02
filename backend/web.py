"""Shared same-origin API policy for the durable Firestore application."""
from fastapi import Request
from fastapi.responses import JSONResponse


def install_policy(app):
    @app.middleware('http')
    async def policy(request: Request, call_next):
        if request.url.path.startswith('/api/') and request.method in ('POST', 'PUT', 'PATCH', 'DELETE'):
            if request.headers.get('origin') != app.state.origin:
                return JSONResponse({'detail': '허용되지 않은 요청 출처입니다.'}, status_code=403)
            if request.headers.get('content-type', '').split(';')[0] != 'application/json':
                return JSONResponse({'detail': 'JSON 요청이 필요합니다.'}, status_code=415)
            size, chunks = 0, []
            async for chunk in request.stream():
                size += len(chunk)
                if size > 8192:
                    return JSONResponse({'detail': '요청이 너무 큽니다.'}, status_code=413)
                chunks.append(chunk)
            request._body = b''.join(chunks)
        response = await call_next(request)
        if request.url.path.startswith('/api/'):
            response.headers['Cache-Control'] = 'no-store'
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Referrer-Policy'] = 'no-referrer'
        response.headers['Content-Security-Policy'] = (
            "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
            "connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
        return response
