"""
Catalog endpoints — replaces backend/server.py.

  GET /api/categories
  GET /api/search?q=
  GET /api/products?q=&alpha=&category=&product_type=&page=&page_size=
  GET /api/products/meta
  GET /api/products/{product_id}

Categories and individual product pages are Redis-cached since they
change only when the ETL re-runs (not per-request). Search suggestions
are cached for 5 minutes to absorb burst typeahead traffic.
"""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.cache import cache
from app.config import get_settings
from app.database import get_db
from app.services import drug_lookup_service as svc

router = APIRouter(prefix="/api", tags=["catalog"])
settings = get_settings()


@router.get("/categories")
async def get_categories(session: AsyncSession = Depends(get_db)):
    cached = await cache.get("pharma:categories")
    if cached is not None:
        return cached
    result = await svc.get_categories_hierarchy(session)
    await cache.set("pharma:categories", result, ttl=settings.CACHE_TTL_CATEGORIES)
    return result


@router.get("/search")
async def search(q: str = Query("", min_length=0), session: AsyncSession = Depends(get_db)):
    q = q.strip()
    if not q:
        return []
    key = cache.make_key("search", q)
    cached = await cache.get(key)
    if cached is not None:
        return cached
    result = await svc.search_suggestions(session, q)
    await cache.set(key, result, ttl=settings.CACHE_TTL_SEARCH)
    return result


@router.get("/products")
async def get_products(
    q: str = Query(""),
    alpha: str = Query(""),
    category: str = Query(""),
    product_type: str = Query("", description="Filter: DRUG or OTC"),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    session: AsyncSession = Depends(get_db),
):
    # Returns a bare JSON array for frontend compatibility (unchanged from old server.py)
    items, _ = await svc.list_products(
        session, q=q, alpha=alpha, category=category,
        product_type=product_type, page=page, page_size=page_size,
    )
    return items


@router.get("/products/meta")
async def get_products_meta(
    q: str = Query(""),
    alpha: str = Query(""),
    category: str = Query(""),
    product_type: str = Query(""),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    session: AsyncSession = Depends(get_db),
):
    """Same filters as /api/products but wrapped with pagination metadata."""
    items, total = await svc.list_products(
        session, q=q, alpha=alpha, category=category,
        product_type=product_type, page=page, page_size=page_size,
    )
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.get("/products/{product_id}")
async def get_product(product_id: int, session: AsyncSession = Depends(get_db)):
    key = f"pharma:product:{product_id}"
    cached = await cache.get(key)
    if cached is not None:
        return cached
    product = await svc.get_product_by_id(session, product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    await cache.set(key, product, ttl=settings.CACHE_TTL_PRODUCT)
    return product
