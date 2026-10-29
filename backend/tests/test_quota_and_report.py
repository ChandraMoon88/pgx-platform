import io
import pytest
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.config import get_settings
from app.database import get_db
from app.main import app
from app.security import create_access_token

SAMPLE_GENOME = (
    b"rsid\tchromosome\tposition\tgenotype\n"
    b"rs4244285\t10\t94781859\tAA\n"
)

@pytest.mark.asyncio
async def test_quota_limit_and_reset():
    settings = get_settings()
    engine = create_async_engine(settings.DATABASE_URL, poolclass=NullPool)
    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async def _get_test_db():
        async with session_factory() as s:
            yield s

    app.dependency_overrides[get_db] = _get_test_db

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # 1. Login to get/create test user
            login_resp = await client.post(
                "/api/auth/login",
                json={"email": "quota_test_user@pharmasafe.com", "password": "password123"}
            )
            assert login_resp.status_code == 200
            user_data = login_resp.json()["user"]
            user_id = user_data["id"]
            user_token = login_resp.json()["access_token"]
            user_headers = {"Authorization": f"Bearer {user_token}"}
            admin_headers = {
                "Authorization": f"Bearer {create_access_token(user_id=1, role='admin')}",
            }
            assert user_data["analysis_limit"] == 5

            # Reset count first to ensure clean state
            await client.post(f"/api/admin/users/{user_id}/reset-quota", headers=admin_headers)

            # 2. Upload file five times
            for i in range(5):
                files = {"file": (f"test_{i}.txt", io.BytesIO(SAMPLE_GENOME), "text/plain")}
                data = {"user_id": str(user_id)}
                resp = await client.post("/api/pgx/analyze", files=files, data=data, headers=user_headers)
                assert resp.status_code == 200
                res_json = resp.json()
                assert res_json["analysis_count"] == i + 1
                assert res_json["analysis_limit"] == 5
                assert len(res_json["full_recommendation_table"]) >= 189

            # 3. Sixth upload must be blocked with HTTP 429
            files = {"file": ("test_6.txt", io.BytesIO(SAMPLE_GENOME), "text/plain")}
            data = {"user_id": str(user_id)}
            blocked_resp = await client.post("/api/pgx/analyze", files=files, data=data, headers=user_headers)
            assert blocked_resp.status_code == 429
            assert "Report limit reached" in blocked_resp.json()["detail"]

            # 4. Check quota endpoint
            quota_resp = await client.get(f"/api/auth/quota?user_id={user_id}", headers=user_headers)
            assert quota_resp.status_code == 200
            quota_data = quota_resp.json()
            assert quota_data["analysis_count"] == 5
            assert quota_data["remaining"] == 0

            # 5. Admin resets quota
            reset_resp = await client.post(f"/api/admin/users/{user_id}/reset-quota", headers=admin_headers)
            assert reset_resp.status_code == 200
            assert reset_resp.json()["analysis_count"] == 0

            # 6. Upload can now proceed again!
            files = {"file": ("test_after_reset.txt", io.BytesIO(SAMPLE_GENOME), "text/plain")}
            data = {"user_id": str(user_id)}
            success_resp = await client.post("/api/pgx/analyze", files=files, data=data, headers=user_headers)
            assert success_resp.status_code == 200
            assert success_resp.json()["analysis_count"] == 1

            # Cleanup: reset quota back to 0
            await client.post(f"/api/admin/users/{user_id}/reset-quota", headers=admin_headers)
    finally:
        app.dependency_overrides.clear()
        await engine.dispose()
