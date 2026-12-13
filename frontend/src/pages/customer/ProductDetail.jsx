import { useEffect, useRef, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { Button } from "@/components/ui/button";
import { StarRating } from "@/components/StarRating";
import { ProductReviews } from "@/components/ProductReviews";
import { PriceTag } from "@/components/PriceTag";
import { ProductCarousel } from "@/components/ProductCarousel";
import { cn } from "@/lib/utils";
import { cloudinaryImage } from "@/lib/cloudinary";
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageCircle,
  Plus,
  Minus,
  Zap,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

export default function ProductDetails() {
  const { id } = useParams();
  const navigate = useNavigate();

  const { user, accessToken } = useAuth();
  const { addToCart } = useCart();

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const addLockRef = useRef(false);
  const imageTouchStartX = useRef(null);

  const [message, setMessage] = useState("");
  const [wishlistMsg, setWishlistMsg] = useState("");

  const [isWishlisted, setIsWishlisted] = useState(false);
  const [wishlistLoading, setWishlistLoading] = useState(false);

  const [activeImage, setActiveImage] = useState(0);
  const [activeDescTab, setActiveDescTab] = useState(0);
  const [openAccordion, setOpenAccordion] = useState(0);

  const [chatOpen, setChatOpen] = useState(false);
  const [chatText, setChatText] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState("");

  const [relatedProducts, setRelatedProducts] = useState([]);
  const [recommendedProducts, setRecommendedProducts] = useState([]);
  const [selectedVariantKey, setSelectedVariantKey] = useState("");

  useEffect(() => {
    let cancelled = false;

    const loadProduct = async () => {
      try {
        setLoading(true);
        setError("");
        setRelatedProducts([]);
        setRecommendedProducts([]);

        const data = await api(`/products/${id}`);

        if (!cancelled) {
          setProduct(data);
          // Only auto-select when there is exactly one variant
          let initialKey = "";
          if (
            data?.hasVariants &&
            Array.isArray(data.variants) &&
            data.variants.length === 1
          ) {
            initialKey = data.variants[0]?.key || "";
          }
          setSelectedVariantKey(initialKey);
          setActiveImage(0);
          setActiveDescTab(0);
          setOpenAccordion(0);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Failed to load product");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    if (id) {
      loadProduct();
    }

    return () => {
      cancelled = true;
    };
  }, [id]);

  // Related = same subcategory/category (product.category is the leaf / subcategory)
  // Recommended = other popular products
  useEffect(() => {
    if (!product?._id) return;

    let cancelled = false;

    const loadSuggestions = async () => {
      try {
        // product.category is the assigned category — usually a subcategory
        const categoryId =
          typeof product.category === "string"
            ? product.category
            : product.category?._id;

        const [relatedRes, recommendedRes] = await Promise.all([
          categoryId
            ? api(
                `/products?category=${categoryId}&limit=16&compact=true&includeTotal=false`
              ).catch(() => null)
            : Promise.resolve(null),
          api(`/products?limit=12&compact=true&includeTotal=false`).catch(
            () => null
          ),
        ]);

        if (cancelled) return;

        const normalize = (data) =>
          Array.isArray(data) ? data : data?.products || [];

        const related = normalize(relatedRes).filter(
          (p) => String(p._id) !== String(product._id)
        );

        const relatedIds = new Set(related.map((p) => String(p._id)));

        const recommended = normalize(recommendedRes)
          .filter(
            (p) =>
              String(p._id) !== String(product._id) &&
              !relatedIds.has(String(p._id))
          )
          .slice(0, 8);

        setRelatedProducts(related);
        setRecommendedProducts(recommended);
      } catch (err) {
        console.error("Failed to load product suggestions:", err);
      }
    };

    loadSuggestions();

    return () => {
      cancelled = true;
    };
  }, [product]);

  useEffect(() => {
    let cancelled = false;

    const checkWishlist = async () => {
      if (!user || user.role !== "customer" || !accessToken || !id) {
        setIsWishlisted(false);
        return;
      }

      try {
        const data = await api("/wishlist", {
          accessToken,
        });

        if (cancelled) return;

        const wishlistItems = Array.isArray(data)
          ? data
          : data?.items || data?.wishlist || [];

        const exists = wishlistItems.some((item) => {
          const productId =
            typeof item.product === "string"
              ? item.product
              : item.product?._id;

          return String(productId) === String(id);
        });

        setIsWishlisted(exists);
      } catch (err) {
        console.error("Failed to check wishlist:", err);
        setIsWishlisted(false);
      }
    };

    checkWishlist();

    return () => {
      cancelled = true;
    };
  }, [user, accessToken, id]);

  const [quantity, setQuantity] = useState(1);

  const handleAddToCart = async () => {
    if (!user) {
      navigate("/login");
      return;
    }

    if (user.role !== "customer") {
      setMessage("Only customers can add products to cart.");
      return;
    }

    if (!product?._id) {
      setMessage("Product information is missing.");
      return;
    }

    if (
      product.hasVariants &&
      Array.isArray(product.variants) &&
      product.variants.length > 0 &&
      !selectedVariantKey
    ) {
      setMessage("Please select an option (size, color, etc.).");
      return;
    }

    if (addLockRef.current || adding) return;
    addLockRef.current = true;
    setAdding(true);
    setMessage("");
    setWishlistMsg("");

    try {
      await addToCart(product._id, quantity, selectedVariantKey || "");
      setMessage("Added to cart!");
    } catch (err) {
      setMessage(err.message || "Failed to add product to cart.");
    } finally {
      addLockRef.current = false;
      setAdding(false);
    }
  };

  const handleBuyNow = async () => {
    if (!user) {
      navigate("/login");
      return;
    }

    if (user.role !== "customer") {
      setMessage("Only customers can buy products.");
      return;
    }

    if (!product?._id) {
      setMessage("Product information is missing.");
      return;
    }

    if (
      product.hasVariants &&
      Array.isArray(product.variants) &&
      product.variants.length > 0 &&
      !selectedVariantKey
    ) {
      setMessage("Please select an option (size, color, etc.).");
      return;
    }

    if (addLockRef.current || adding) return;
    addLockRef.current = true;
    setAdding(true);
    setMessage("");
    setWishlistMsg("");

    try {
      await addToCart(product._id, quantity, selectedVariantKey || "");
      navigate("/checkout");
    } catch (err) {
      setMessage(err.message || "Failed to proceed to checkout.");
    } finally {
      addLockRef.current = false;
      setAdding(false);
    }
  };

  const handleAddToWishlist = async () => {
    if (!user) {
      navigate("/login");
      return;
    }

    if (user.role !== "customer") {
      setWishlistMsg("Only customers can use the wishlist.");
      return;
    }

    if (!product?._id) {
      setWishlistMsg("Product information is missing.");
      return;
    }

    if (wishlistLoading) return;

    setWishlistLoading(true);
    setWishlistMsg("");
    setMessage("");

    try {
      if (isWishlisted) {
        await api(`/wishlist/remove/${product._id}`, {
          method: "DELETE",
          accessToken,
        });

        setIsWishlisted(false);
        setWishlistMsg("Removed from wishlist.");
      } else {
        await api("/wishlist/add", {
          method: "POST",
          accessToken,
          body: JSON.stringify({
            productId: product._id,
          }),
        });

        setIsWishlisted(true);
        setWishlistMsg("Added to wishlist!");
      }
    } catch (err) {
      setWishlistMsg(
        err.message || "Failed to update wishlist."
      );
    } finally {
      setWishlistLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2">
          <div className="aspect-square animate-pulse rounded-xl bg-muted" />

          <div className="space-y-5">
            <div className="h-5 w-32 animate-pulse rounded bg-muted" />
            <div className="h-10 w-3/4 animate-pulse rounded bg-muted" />
            <div className="h-8 w-40 animate-pulse rounded bg-muted" />
            <div className="h-32 animate-pulse rounded bg-muted" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 text-center">
        <h1 className="text-2xl font-bold">
          Product not found
        </h1>

        <p className="mt-2 text-muted-foreground">
          {error || "This product is no longer available."}
        </p>

        <Link
          to="/"
          className="mt-6 inline-block underline"
        >
          Back to home
        </Link>
      </div>
    );
  }

  const handleOpenChat = () => {
    if (!user) {
      navigate("/login");
      return;
    }

    if (user.role !== "customer") {
      alert("Only customers can contact support.");
      return;
    }

    setChatError("");
    setChatText("");
    setChatOpen(true);
  };

  const handleSendChat = async (e) => {
    e.preventDefault();
    if (!chatText.trim() || chatSending) return;

    setChatSending(true);
    setChatError("");

    try {
      const chat = await api("/chats/start", {
        method: "POST",
        accessToken,
        body: {
          productId: product._id, // optional context
          message: chatText.trim(),
        },
      });

      setChatOpen(false);
      navigate(`/chats/${chat._id}`);
    } catch (err) {
      setChatError(err.message || "Failed to start chat");
    } finally {
      setChatSending(false);
    }
  };

  const images = (product.images || [])
    .map((img) => (typeof img === "string" ? img : img?.url))
    .filter(Boolean);

  const currentImage = images[activeImage] || images[0] || null;
  const hasFinalPrice =
    product.finalPrice != null &&
    Number.isFinite(Number(product.finalPrice));
  const structuredPrice = hasFinalPrice
    ? Number(product.finalPrice)
    : Number(
        (
          Number(product.price || 0) *
          (1 - Number(product.discountPercentage || 0) / 100)
        ).toFixed(2)
      );
  const structuredProduct = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: product.description || "",
    image: images,
    brand: product.brand
      ? { "@type": "Brand", name: product.brand }
      : undefined,
    offers: {
      "@type": "Offer",
      priceCurrency: "NPR",
      price: structuredPrice.toFixed(2),
      availability:
        Number(product.stock) > 0
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
      url: window.location.href,
      seller: product.vendor?.storeName
        ? {
            "@type": "Organization",
            name: product.vendor.storeName,
            url: `${window.location.origin}/store/${product.vendor.storeSlug}`,
          }
        : undefined,
    },
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <script type="application/ld+json">
        {JSON.stringify(structuredProduct).replace(/</g, "\\u003c")}
      </script>
      <div className="grid gap-10 md:grid-cols-2">

        {/* Product Images */}
        <div>
          {/* Main image */}
          <div
            className="relative mx-auto aspect-square w-full max-w-sm touch-pan-y overflow-hidden rounded-xl border bg-muted sm:max-w-md"
            onTouchStart={(event) => {
              imageTouchStartX.current = event.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(event) => {
              const startX = imageTouchStartX.current;
              const endX = event.changedTouches[0]?.clientX;
              imageTouchStartX.current = null;

              if (
                images.length < 2 ||
                startX == null ||
                endX == null ||
                Math.abs(endX - startX) < 40
              ) {
                return;
              }

              const direction = endX < startX ? 1 : -1;
              setActiveImage(
                (current) => (current + direction + images.length) % images.length,
              );
            }}
          >
            {currentImage ? (
              <img
                src={cloudinaryImage(currentImage, { width: 900 })}
                srcSet={`${cloudinaryImage(currentImage, { width: 500 })} 500w, ${cloudinaryImage(currentImage, { width: 700 })} 700w, ${cloudinaryImage(currentImage, { width: 900 })} 900w, ${cloudinaryImage(currentImage, { width: 1200 })} 1200w`}
                sizes="(max-width: 768px) 100vw, 50vw"
                alt={product.title}
                className="h-full w-full object-contain bg-card p-4"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-muted-foreground">
                No image available
              </div>
            )}
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous product image"
                  onClick={() =>
                    setActiveImage((current) =>
                      (current - 1 + images.length) % images.length,
                    )
                  }
                  className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-border/70 bg-background/90 text-foreground shadow-sm transition hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  aria-label="Next product image"
                  onClick={() =>
                    setActiveImage((current) =>
                      (current + 1) % images.length,
                    )
                  }
                  className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-border/70 bg-background/90 text-foreground shadow-sm transition hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
                <span className="absolute bottom-3 right-3 rounded-full bg-background/90 px-2.5 py-1 text-xs font-medium text-foreground shadow-sm">
                  {activeImage + 1} / {images.length}
                </span>
              </>
            )}
          </div>

          {/* Thumbnails */}
          {images.length > 1 && (
            <div className="mx-auto mt-3 flex max-w-sm gap-3 overflow-x-auto pb-1 sm:max-w-md">
              {images.map((img, index) => (
                <button
                  key={img + index}
                  type="button"
                  onClick={() => setActiveImage(index)}
                  aria-label={`View image ${index + 1} of ${product.title}`}
                  aria-current={index === activeImage}
                  className={cn(
                    "h-20 w-20 shrink-0 overflow-hidden rounded-lg border-2 bg-card transition",
                    index === activeImage
                      ? "border-primary"
                      : "border-transparent hover:border-muted-foreground/30"
                  )}
                >
                  <img
                    src={cloudinaryImage(img, { width: 160 })}
                    alt=""
                    className="h-full w-full object-contain p-1"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Information */}
        <div>
          {/* Brand & Category Header */}
          <div className="flex items-center justify-between">
            {product.brand ? (
              <span className="inline-flex items-center rounded-md bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary tracking-wider uppercase">
                {product.brand}
              </span>
            ) : <span />}
            {product.category?.name && (
              <span className="text-sm text-muted-foreground font-medium">
                {product.category.name}
              </span>
            )}
          </div>

          {/* Title */}
          <h1 className="mt-3 text-3xl font-bold tracking-tight">
            {product.title}
          </h1>

          {/* Ratings & Average Rating Display */}
          <div className="mt-3 flex items-center gap-3">
            <div className="flex items-center text-amber-500">
              <StarRating value={product.ratings?.average || 0} readOnly size={18} />
            </div>
            <span className="text-sm font-semibold text-foreground">
              {Number(product.ratings?.average || 0).toFixed(1)} / 5.0
            </span>
            <span className="text-sm text-muted-foreground">
              ({product.ratings?.count || 0} customer review{product.ratings?.count !== 1 ? "s" : ""})
            </span>
          </div>

          {/* Chat with us */}
          {(!user || user.role === "customer") && (
            <div className="mt-4">
              <button
                type="button"
                onClick={handleOpenChat}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-info bg-info px-4 py-2 text-sm font-semibold text-info-foreground shadow-sm transition hover:bg-info/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info focus-visible:ring-offset-2"
              >
                <MessageCircle className="h-4 w-4" />
                Chat with vendor/support
              </button>
            </div>
          )}

          {/* Price */}
          <div className="mt-6 border-y py-4">
            {product.hasVariants &&
              Array.isArray(product.variants) &&
              product.variants.length > 0 && (
                <div className="space-y-4 mb-4">
                  {(() => {
                    const normName = (n) => String(n || "").trim();
                    const attrNames = [];
                    for (const v of product.variants) {
                      for (const a of v.attributes || []) {
                        const n = normName(a.name);
                        if (n && !attrNames.includes(n)) attrNames.push(n);
                      }
                    }

                    const isColorAttr = (name) =>
                      /colou?r/i.test(name || "");

                    const colorToHex = (value) => {
                      const key = String(value || "")
                        .trim()
                        .toLowerCase()
                        .replace(/\s+/g, "");
                      const map = {
                        red: "#ef4444",
                        blue: "#3b82f6",
                        green: "#22c55e",
                        yellow: "#eab308",
                        orange: "#f97316",
                        purple: "#a855f7",
                        pink: "#ec4899",
                        black: "#171717",
                        white: "#f5f5f5",
                        gray: "#9ca3af",
                        grey: "#9ca3af",
                        brown: "#92400e",
                        beige: "#d6c6a8",
                        navy: "#1e3a5f",
                        gold: "#ca8a04",
                        silver: "#c0c0c0",
                        maroon: "#7f1d1d",
                        teal: "#14b8a6",
                        cyan: "#06b6d4",
                        cream: "#fffdd0",
                        khaki: "#c3b091",
                        olive: "#808000",
                      };
                      if (map[key]) return map[key];
                      if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(key)) return key;
                      return null;
                    };

                    const selectedMap = {};
                    let selectedLabel = "";
                    if (selectedVariantKey) {
                      const cur = product.variants.find(
                        (v) => v.key === selectedVariantKey
                      );
                      if (cur) {
                        selectedLabel = cur.label || "";
                        for (const a of cur.attributes || []) {
                          const n = normName(a.name);
                          const val = String(a.value || "").trim();
                          if (n && val) selectedMap[n] = val;
                        }
                      }
                    }

                    const allValuesFor = (name) => {
                      const set = new Set();
                      for (const v of product.variants) {
                        for (const a of v.attributes || []) {
                          if (normName(a.name) === name && a.value) {
                            set.add(String(a.value).trim());
                          }
                        }
                      }
                      return [...set];
                    };

                    const valuesFor = (name) => {
                      const set = new Set();
                      for (const v of product.variants) {
                        if (Number(v.stock) < 1) continue;
                        const attrs = v.attributes || [];
                        if (!attrs.some((a) => normName(a.name) === name && a.value))
                          continue;
                        const compatible = attrNames.every((n) => {
                          if (n === name) return true;
                          if (selectedMap[n] == null) return true;
                          return attrs.some(
                            (a) =>
                              normName(a.name) === n &&
                              String(a.value).trim() === selectedMap[n]
                          );
                        });
                        if (compatible) {
                          for (const a of attrs) {
                            if (normName(a.name) === name && a.value) {
                              set.add(String(a.value).trim());
                            }
                          }
                        }
                      }
                      if (selectedMap[name]) set.add(selectedMap[name]);
                      if (set.size === 0) return allValuesFor(name);
                      return [...set];
                    };

                    const isValueAvailable = (name, value) => {
                      return product.variants.some((v) => {
                        if (Number(v.stock) < 1) return false;
                        const attrs = v.attributes || [];
                        if (
                          !attrs.some(
                            (a) =>
                              normName(a.name) === name &&
                              String(a.value).trim() === value
                          )
                        )
                          return false;
                        return attrNames.every((n) => {
                          if (n === name) return true;
                          if (selectedMap[n] == null) return true;
                          return attrs.some(
                            (a) =>
                              normName(a.name) === n &&
                              String(a.value).trim() === selectedMap[n]
                          );
                        });
                      });
                    };

                    const findBestMatch = (want) => {
                      const entries = Object.entries(want);
                      let match = product.variants.find((v) => {
                        if (Number(v.stock) < 1) return false;
                        const attrs = v.attributes || [];
                        return entries.every(([n, val]) =>
                          attrs.some(
                            (a) =>
                              normName(a.name) === n &&
                              String(a.value).trim() === val
                          )
                        );
                      });
                      if (match) return match;
                      return (
                        product.variants.find((v) => {
                          const attrs = v.attributes || [];
                          return entries.every(([n, val]) =>
                            attrs.some(
                              (a) =>
                                normName(a.name) === n &&
                                String(a.value).trim() === val
                            )
                          );
                        }) || null
                      );
                    };

                    const pick = (name, value) => {
                      if (selectedMap[name] === value) {
                        const remaining = { ...selectedMap };
                        delete remaining[name];
                        if (Object.keys(remaining).length === 0) {
                          setSelectedVariantKey("");
                          return;
                        }
                        const match = findBestMatch(remaining);
                        setSelectedVariantKey(match ? match.key : "");
                        return;
                      }

                      const next = { [name]: value };
                      for (const n of attrNames) {
                        if (n === name) continue;
                        if (selectedMap[n] == null) continue;
                        const stillOk = product.variants.some((v) => {
                          if (Number(v.stock) < 1) return false;
                          const attrs = v.attributes || [];
                          return (
                            attrs.some(
                              (a) =>
                                normName(a.name) === name &&
                                String(a.value).trim() === value
                            ) &&
                            attrs.some(
                              (a) =>
                                normName(a.name) === n &&
                                String(a.value).trim() === selectedMap[n]
                            )
                          );
                        });
                        if (stillOk) next[n] = selectedMap[n];
                      }

                      const match = findBestMatch(next);
                      if (match) {
                        setSelectedVariantKey(match.key);
                      } else {
                        const fallback = findBestMatch({ [name]: value });
                        setSelectedVariantKey(fallback ? fallback.key : "");
                      }
                    };

                    return (
                      <>
                        <div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                          {selectedVariantKey && selectedLabel ? (
                            <p>
                              <span className="text-muted-foreground">Selected: </span>
                              <span className="font-semibold text-foreground">
                                {selectedLabel}
                              </span>
                              <button
                                type="button"
                                className="ml-2 text-xs text-primary underline hover:no-underline"
                                onClick={() => setSelectedVariantKey("")}
                              >
                                Clear all
                              </button>
                            </p>
                          ) : (
                            <p className="text-muted-foreground">
                              Please select your options below
                            </p>
                          )}
                        </div>

                        {attrNames.map((name) => {
                          const values = valuesFor(name);
                          const colorMode = isColorAttr(name);
                          const currentVal = selectedMap[name] || null;

                          return (
                            <div key={name} className="space-y-2">
                              <p className="text-sm font-medium">
                                {name}{" "}
                                {currentVal ? (
                                  <span className="ml-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                                    {currentVal}
                                  </span>
                                ) : (
                                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                                    (choose one)
                                  </span>
                                )}
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {values.map((value) => {
                                  const selected = currentVal === value;
                                  const available = isValueAvailable(name, value);
                                  const hex = colorMode ? colorToHex(value) : null;

                                  if (colorMode) {
                                    return (
                                      <button
                                        key={value}
                                        type="button"
                                        title={value}
                                        disabled={!available && !selected}
                                        onClick={() => pick(name, value)}
                                        className={cn(
                                          "relative h-10 w-10 shrink-0 rounded-full border-2 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                                          selected
                                            ? "border-primary ring-2 ring-primary ring-offset-2 scale-110 z-10"
                                            : "border-muted-foreground/30 hover:border-primary/60",
                                          !available &&
                                            !selected &&
                                            "opacity-30 cursor-not-allowed"
                                        )}
                                        style={{
                                          backgroundColor: hex || "#e5e5e5",
                                        }}
                                      >
                                        {selected && (
                                          <span
                                            className={cn(
                                              "absolute inset-0 flex items-center justify-center text-sm font-bold",
                                              hex === "#f5f5f5" ||
                                                hex === "#fffdd0" ||
                                                hex === "#d6c6a8" ||
                                                hex === "#eab308"
                                                ? "text-neutral-900"
                                                : "text-white"
                                            )}
                                          >
                                            ✓
                                          </span>
                                        )}
                                        <span className="sr-only">{value}</span>
                                      </button>
                                    );
                                  }

                                  return (
                                    <button
                                      key={value}
                                      type="button"
                                      disabled={!available && !selected}
                                      onClick={() => pick(name, value)}
                                      className={cn(
                                        "min-w-12 rounded-lg border-2 px-3 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                                        selected
                                          ? "border-primary bg-primary text-primary-foreground shadow-md ring-2 ring-primary/30"
                                          : "border-border bg-background hover:border-primary/50",
                                        !available &&
                                          !selected &&
                                          "opacity-30 cursor-not-allowed line-through"
                                      )}
                                    >
                                      {value}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </>
                    );

                  })()}
                </div>
              )}

            <PriceTag
              product={
                selectedVariantKey && product.variants
                  ? {
                      ...product,
                      price:
                        product.variants.find((v) => v.key === selectedVariantKey)
                          ?.price ?? product.price,
                    }
                  : product
              }
              size="lg"
            />
          </div>

          {/* Description — layout chosen by vendor */}
          <div className="mt-6">
            {(() => {
              const sections =
                Array.isArray(product.descriptionSections) &&
                product.descriptionSections.length > 0
                  ? product.descriptionSections.filter(
                      (s) => (s.title && s.title.trim()) || (s.content && s.content.trim())
                    )
                  : product.description
                    ? [{ title: "", content: product.description }]
                    : [];

              if (sections.length === 0) {
                return (
                  <p className="leading-7 text-muted-foreground">
                    No description available.
                  </p>
                );
              }

              const style = product.descriptionStyle || "paragraphs";

              if (style === "cards") {
                return (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {sections.map((s, i) => (
                      <div
                        key={i}
                        className="rounded-xl border bg-card p-4 shadow-sm"
                      >
                        {s.title?.trim() && (
                          <h3 className="mb-2 text-sm font-semibold tracking-tight">
                            {s.title}
                          </h3>
                        )}
                        <p className="whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
                          {s.content}
                        </p>
                      </div>
                    ))}
                  </div>
                );
              }

              if (style === "tabs") {
                return (
                  <div>
                    <div className="mb-3 flex flex-wrap gap-1 border-b">
                      {sections.map((s, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setActiveDescTab(i)}
                          className={cn(
                            "px-3 py-2 text-sm font-medium transition-colors border-b-2 -mb-px",
                            activeDescTab === i
                              ? "border-primary text-foreground"
                              : "border-transparent text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {s.title?.trim() || `Section ${i + 1}`}
                        </button>
                      ))}
                    </div>
                    <div className="rounded-lg bg-muted/40 p-4">
                      {sections[activeDescTab]?.title?.trim() && (
                        <h3 className="mb-2 font-semibold">
                          {sections[activeDescTab].title}
                        </h3>
                      )}
                      <p className="whitespace-pre-wrap leading-7 text-muted-foreground">
                        {sections[activeDescTab]?.content}
                      </p>
                    </div>
                  </div>
                );
              }

              if (style === "accordion") {
                return (
                  <div className="divide-y rounded-xl border">
                    {sections.map((s, i) => {
                      const open = openAccordion === i;
                      return (
                        <div key={i}>
                          <button
                            type="button"
                            onClick={() =>
                              setOpenAccordion(open ? -1 : i)
                            }
                            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-medium hover:bg-muted/50"
                          >
                            <span>
                              {s.title?.trim() || `Section ${i + 1}`}
                            </span>
                            <span className="text-muted-foreground">
                              {open ? "−" : "+"}
                            </span>
                          </button>
                          {open && (
                            <div className="px-4 pb-4">
                              <p className="whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
                                {s.content}
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              }

              if (style === "list") {
                return (
                  <ol className="space-y-4">
                    {sections.map((s, i) => (
                      <li key={i} className="flex gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                          {i + 1}
                        </span>
                        <div>
                          {s.title?.trim() && (
                            <h3 className="mb-1 text-sm font-semibold">
                              {s.title}
                            </h3>
                          )}
                          <p className="whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
                            {s.content}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                );
              }

              return (
                <div className="space-y-5">
                  {sections.map((s, i) => (
                    <div key={i}>
                      {s.title?.trim() && (
                        <h3 className="mb-1.5 text-base font-semibold tracking-tight">
                          {s.title}
                        </h3>
                      )}
                      <p className="whitespace-pre-wrap leading-7 text-muted-foreground">
                        {s.content}
                      </p>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>

          {/* Quantity & Actions */}
          <div className="mt-8 space-y-4">
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium">Quantity:</span>
              <div className="flex items-center rounded-lg border border-border bg-card">
                <button
                  type="button"
                  className="flex h-9 w-9 items-center justify-center text-muted-foreground transition hover:text-foreground disabled:opacity-40"
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-10 text-center text-sm font-semibold">
                  {quantity}
                </span>
                <button
                  type="button"
                  className="flex h-9 w-9 items-center justify-center text-muted-foreground transition hover:text-foreground"
                  onClick={() => setQuantity((q) => q + 1)}
                  aria-label="Increase quantity"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex gap-3">
              {/* Add to Cart */}
              <Button
                className="flex-1"
                size="lg"
                disabled={adding}
                onClick={handleAddToCart}
              >
                {adding ? "Adding..." : "Add to Cart"}
              </Button>

              {/* Buy Now */}
              <Button
                variant="default"
                className="flex-1 bg-primary text-primary-foreground hover:opacity-90"
                size="lg"
                disabled={adding}
                onClick={handleBuyNow}
              >
                <Zap className="mr-1.5 h-4 w-4" />
                Buy Now
              </Button>

              {/* Wishlist */}
              <Button
                variant="outline"
                size="lg"
                disabled={wishlistLoading}
                onClick={handleAddToWishlist}
                aria-label={
                  isWishlisted
                    ? "Remove from wishlist"
                    : "Add to wishlist"
                }
              >
                <Heart
                  className={
                    isWishlisted
                      ? "fill-destructive text-destructive"
                      : ""
                  }
                />
              </Button>
            </div>
          </div>

          {/* Cart message */}
          {message && (
            <p className="mt-3 text-center text-sm text-muted-foreground">
              {message}
            </p>
          )}

          {/* Wishlist message */}
          {wishlistMsg && (
            <p className="mt-2 text-center text-sm text-muted-foreground">
              {wishlistMsg}
            </p>
          )}
        </div>
      </div>

      <ProductReviews productId={product._id} />

      {/* Related products — same subcategory / category, horizontal scroll when many */}
      {relatedProducts.length > 0 && (
        <div className="mt-12">
          <ProductCarousel
            products={relatedProducts}
            title={
              product.category?.name
                ? `More in ${product.category.name}`
                : "Related products"
            }
            note="Same subcategory"
            link={
              product.category?._id
                ? `/products?category=${product.category._id}`
                : "/products"
            }
            linkLabel="View all in category"
            cardWidth={200}
          />
        </div>
      )}

      {/* Recommended products */}
      {recommendedProducts.length > 0 && (
        <div className="mt-10 mb-6">
          <ProductCarousel
            products={recommendedProducts}
            title="Recommended for you"
            note="You might also like"
            link="/products"
            linkLabel="Explore all"
            cardWidth={200}
          />
        </div>
      )}

      {/* Chat with us dialog */}
      <Dialog open={chatOpen} onOpenChange={setChatOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Chat with us</DialogTitle>
            <DialogDescription>
              Send a message to our support team about{" "}
              <span className="font-medium text-foreground">
                {product.title}
              </span>
              . We'll reply here — you can find this conversation later
              under Messages.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSendChat} className="space-y-3">
            <Textarea
              autoFocus
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="Write your message..."
              disabled={chatSending}
              maxLength={1000}
            />

            {chatError && (
              <p className="text-sm text-destructive">{chatError}</p>
            )}

            <DialogFooter>
              <Button
                type="submit"
                disabled={chatSending || !chatText.trim()}
              >
                {chatSending ? "Sending..." : "Send"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  );
}
