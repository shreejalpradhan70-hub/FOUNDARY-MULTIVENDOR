import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";

export default function AdminReturns() {
  const { accessToken } = useAuth();
  const [returns, setReturns] = useState([]);
  const [references, setReferences] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadReturns = useCallback(async () => {
    try {
      const data = await api("/returns/admin", { accessToken });
      setReturns(data);
    } catch (err) {
      setError(err.message || "Failed to load return requests");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (accessToken) loadReturns();
  }, [accessToken, loadReturns]);

  const updateStatus = async (request, status) => {
    const refundReference = String(references[request._id] || "").trim();
    if (status === "refunded" && !refundReference) {
      setError("Enter the completed refund reference before marking refunded.");
      return;
    }
    setError("");
    try {
      const updated = await api(`/returns/${request._id}/status`, {
        method: "PUT",
        accessToken,
        body: JSON.stringify({ status, refundReference }),
      });
      setReturns((current) =>
        current.map((item) => (item._id === updated._id ? updated : item))
      );
    } catch (err) {
      setError(err.message || "Failed to update return request");
    }
  };

  if (loading) return <p className="text-muted-foreground">Loading returns...</p>;

  return (
    <section>
      <h1 className="mb-6 text-2xl font-bold">Return requests</h1>
      {error && <p className="mb-4 text-sm text-destructive">{error}</p>}
      {returns.length === 0 ? (
        <p className="text-muted-foreground">No return requests.</p>
      ) : (
        <div className="space-y-4">
          {returns.map((request) => (
            <article key={request._id} className="rounded-xl border p-4">
              <div className="flex flex-wrap justify-between gap-3">
                <div>
                  <p className="font-medium">
                    {request.product?.title || "Product"} —{" "}
                    {request.order?.orderNumber || "Order"}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {request.user?.name} ({request.user?.email})
                  </p>
                  <p className="mt-2 text-sm">{request.reason}</p>
                  {request.details && (
                    <p className="text-sm text-muted-foreground">{request.details}</p>
                  )}
                  <p className="mt-2 text-sm">
                    Refund amount: RS {Number(request.refundAmount || 0).toFixed(2)}
                  </p>
                  <p className="text-sm capitalize">Status: {request.status}</p>
                </div>
                {!["rejected", "cancelled", "refunded"].includes(request.status) && (
                  <div className="flex flex-col gap-2">
                    <div className="flex gap-2">
                      <button
                        className="rounded-md border px-3 py-2 text-sm"
                        onClick={() => updateStatus(request, "approved")}
                      >
                        Approve
                      </button>
                      <button
                        className="rounded-md border px-3 py-2 text-sm"
                        onClick={() => updateStatus(request, "rejected")}
                      >
                        Reject
                      </button>
                    </div>
                    <input
                      aria-label="Completed refund reference"
                      className="rounded-md border px-3 py-2 text-sm"
                      placeholder="Completed refund reference"
                      value={references[request._id] || ""}
                      onChange={(event) =>
                        setReferences((current) => ({
                          ...current,
                          [request._id]: event.target.value,
                        }))
                      }
                    />
                    <button
                      className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground"
                      onClick={() => updateStatus(request, "refunded")}
                    >
                      Record completed refund
                    </button>
                  </div>
                )}
              </div>
              {request.refundReference && (
                <p className="mt-3 text-xs text-muted-foreground">
                  Refund reference: {request.refundReference}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
