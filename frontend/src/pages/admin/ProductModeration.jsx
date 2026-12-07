import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";

export default function ProductModeration() {
  const { accessToken } = useAuth();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadProducts = useCallback(async () => {
    try {
      const data = await api("/products/admin/pending", { accessToken });
      setProducts(data);
    } catch (err) {
      setError(err.message || "Failed to load products");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (accessToken) loadProducts();
  }, [accessToken, loadProducts]);

  const moderate = async (product, status) => {
    setError("");
    try {
      await api(`/products/${product._id}/moderation`, {
        method: "PUT",
        accessToken,
        body: { status },
      });
      setProducts((current) => current.filter((item) => item._id !== product._id));
    } catch (err) {
      setError(err.message || `Failed to ${status} product`);
    }
  };

  if (loading) return <p className="text-muted-foreground">Loading products...</p>;

  return (
    <section>
      <h1 className="mb-6 text-2xl font-bold">Product moderation</h1>
      {error && <p className="mb-4 text-sm text-destructive">{error}</p>}
      {products.length === 0 ? (
        <p className="text-muted-foreground">No products are awaiting review.</p>
      ) : (
        <div className="space-y-4">
          {products.map((product) => (
            <article key={product._id} className="flex flex-wrap gap-4 rounded-xl border p-4">
              {product.images?.[0] && (
                <img
                  src={product.images[0]}
                  alt=""
                  className="h-24 w-24 rounded-md border object-cover"
                />
              )}
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold">{product.title}</h2>
                <p className="text-sm text-muted-foreground">
                  Vendor: {product.vendor?.storeName || "Unavailable"}
                </p>
                <p className="mt-1 text-sm">RS {Number(product.price).toFixed(2)}</p>
                <p className="mt-2 whitespace-pre-wrap text-sm">
                  {product.description}
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground"
                    onClick={() => moderate(product, "approved")}
                  >
                    Approve and publish
                  </button>
                  <button
                    className="rounded-md border px-3 py-2 text-sm"
                    onClick={() => moderate(product, "rejected")}
                  >
                    Reject
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
