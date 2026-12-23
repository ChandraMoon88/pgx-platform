"""Task A: authorization audit fixes — lab-config requires admin."""

import pytest
from fastapi import HTTPException

import app.security as security


def _route_deps(path_suffix: str, method: str = "PUT"):
    from app.main import app

    for route in app.routes:
        if getattr(route, "path", "").endswith(path_suffix) and method in (route.methods or set()):
            return route
    return None


def test_lab_config_route_requires_admin():
    route = _route_deps("/lab-config")
    assert route is not None
    dep_calls = {getattr(d.call, "__name__", "") for d in route.dependant.dependencies}
    assert "require_admin" in dep_calls


@pytest.mark.asyncio
async def test_require_admin_refuses_non_admin(monkeypatch):
    async def _fake_auth(credentials, session, request):
        return {"sub": "7", "role": "user"}

    monkeypatch.setattr(security, "_authenticate_claims", _fake_auth)
    with pytest.raises(HTTPException) as exc:
        await security.require_admin(credentials=None, session=None, request=None)
    assert exc.value.status_code == 403


@pytest.mark.asyncio
async def test_require_admin_refuses_unauthenticated(monkeypatch):
    async def _fake_auth(credentials, session, request):
        raise HTTPException(status_code=401, detail="unauthenticated")

    monkeypatch.setattr(security, "_authenticate_claims", _fake_auth)
    with pytest.raises(HTTPException) as exc:
        await security.require_admin(credentials=None, session=None, request=None)
    assert exc.value.status_code == 401


@pytest.mark.asyncio
async def test_require_admin_allows_admin(monkeypatch):
    async def _fake_auth(credentials, session, request):
        return {"sub": "1", "role": "admin"}

    monkeypatch.setattr(security, "_authenticate_claims", _fake_auth)
    claims = await security.require_admin(credentials=None, session=None, request=None)
    assert claims["role"] == "admin"


def test_kba_admin_routes_all_guarded():
    from app.main import app

    checked = 0
    for route in app.routes:
        path = getattr(route, "path", "")
        if "/kba/" in path and route.methods - {"HEAD", "OPTIONS"}:
            dep_names = {getattr(d.call, "__name__", "") for d in route.dependant.dependencies}
            # admin_router-level dependency is flattened into route dependant
            assert "require_admin" in dep_names, path
            checked += 1
    assert checked >= 8
