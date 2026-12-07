import { lazy, Suspense } from "react";
import { Navigate, Routes, Route } from "react-router-dom";
import CustomerLayout from "@/layouts/CustomerLayout";
import VendorLayout from "@/layouts/VendorLayout";
import AdminLayout from "@/layouts/AdminLayout";
import ProtectedRoute from "@/components/ProtectedRoute";
import { useAuth } from "@/context/AuthContext";

const Products = lazy(() => import("@/pages/vendor/Products"));
const Cart = lazy(() => import("@/pages/customer/Cart"));
const Checkout = lazy(() => import("@/pages/customer/Checkout"));
const Orders = lazy(() => import("@/pages/customer/Orders"));
const OrderDetail = lazy(() => import("@/pages/customer/OrderDetail"));
const OrderPay = lazy(() => import("@/pages/customer/OrderPay"));
const PaymentResult = lazy(() => import("@/pages/customer/PaymentResult"));
const Store = lazy(() => import("@/pages/customer/Store"));
const MyReturns = lazy(() => import("@/pages/customer/MyReturns"));
const VendorEarnings = lazy(() => import("@/pages/vendor/Earnings"));
const AdminCoupons = lazy(() => import("@/pages/admin/Coupons"));
const AdminPayouts = lazy(() => import("@/pages/admin/Payouts"));
const VendorOrders = lazy(() => import("@/pages/vendor/Orders"));
const AdminOrders = lazy(() => import("@/pages/admin/Orders"));
const AdminReturns = lazy(() => import("@/pages/admin/Returns"));
const ProductModeration = lazy(() => import("@/pages/admin/ProductModeration"));
const Shop = lazy(() => import("@/pages/customer/Shop"));
const CategoriesPage = lazy(() => import("@/pages/customer/Categories"));
const VendorProfile = lazy(() => import("@/pages/vendor/Profile"));
const Profile = lazy(() => import("@/pages/customer/Profile"));
const Wishlist = lazy(() => import("@/pages/customer/Wishlist"));
const Users = lazy(() => import("@/pages/admin/Users"));
const Settings = lazy(() => import("@/pages/admin/Settings"));
const Home = lazy(() => import("@/pages/customer/Home"));
const ProductDetails = lazy(() => import("@/pages/customer/ProductDetail"));
const AuthPage = lazy(() => import("@/pages/auth/AuthPage"));
const ForgotPassword = lazy(() => import("@/pages/auth/ForgotPassword"));
const ResetPassword = lazy(() => import("@/pages/auth/ResetPassword"));
const VendorDashboard = lazy(() => import("@/pages/vendor/Dashboard"));
const AdminDashboard = lazy(() => import("@/pages/admin/Dashboard"));
const Categories = lazy(() => import("@/pages/admin/Categories"));
const VendorApprovals = lazy(() => import("@/pages/admin/VendorApprovals"));
const Ads = lazy(() => import("@/pages/admin/Ads"));
const Chats = lazy(() => import("@/pages/Chats"));
const ChatPage = lazy(() => import("@/pages/Chat"));
const Terms = lazy(() => import("@/pages/Terms"));
const Privacy = lazy(() => import("@/pages/Privacy"));
const About = lazy(() => import("@/pages/About"));
const Contact = lazy(() => import("@/pages/Contact"));
const HelpCenter = lazy(() => import("@/pages/HelpCenter"));
const Returns = lazy(() => import("@/pages/Returns"));
const Shipping = lazy(() => import("@/pages/Shipping"));
const FAQ = lazy(() => import("@/pages/FAQ"));
const Vendors = lazy(() => import("@/pages/admin/Vendors"));
const HomepageLayoutEditor = lazy(() => import("@/pages/admin/HomepageLayoutEditor"));

function PageLoader() {
  return <div className="p-8 text-center text-muted-foreground">Loading...</div>;
}

function RoleAwareNotFound() {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader />;
  if (user?.role === "admin") return <Navigate to="/admin" replace />;
  if (user?.role === "vendor") return <Navigate to="/vendor" replace />;
  return <Navigate to="/" replace />;
}

// All page routes, grouped by who may see them: public/customer, auth pages, vendor, admin.
function App() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
      {/* Public + customer pages (shared navbar/footer layout) */}
      <Route element={<CustomerLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/products/:id" element={<ProductDetails />} />
        <Route path="/cart" element={<ProtectedRoute allowedRoles={["customer"]}><Cart /></ProtectedRoute>} />
        <Route path="/checkout" element={<ProtectedRoute allowedRoles={["customer"]}><Checkout /></ProtectedRoute>} />
        <Route path="/orders" element={<ProtectedRoute allowedRoles={["customer"]}><Orders /></ProtectedRoute>} />
        <Route path="/orders/:id" element={<ProtectedRoute allowedRoles={["customer"]}><OrderDetail /></ProtectedRoute>} />
        <Route path="/orders/:id/pay" element={<ProtectedRoute allowedRoles={["customer"]}><OrderPay /></ProtectedRoute>} />
        <Route path="/payment/:result" element={<ProtectedRoute allowedRoles={["customer"]}><PaymentResult /></ProtectedRoute>} />
        <Route path="/products" element={<Shop />} />
        <Route path="/store/:slug" element={<Store />} />
        <Route path="/categories" element={<CategoriesPage />} />
        <Route path="/profile" element={<ProtectedRoute allowedRoles={["customer"]}><Profile /></ProtectedRoute>} />
        <Route path="/wishlist" element={<ProtectedRoute allowedRoles={["customer"]}><Wishlist /></ProtectedRoute>} />
        <Route path="/my-returns" element={<ProtectedRoute allowedRoles={["customer"]}><MyReturns /></ProtectedRoute>} />
        <Route path="/chats" element={<ProtectedRoute><Chats /></ProtectedRoute>} />
        <Route path="/chats/:id" element={<ProtectedRoute><ChatPage /></ProtectedRoute>} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/about" element={<About />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/help" element={<HelpCenter />} />
        <Route path="/returns" element={<Returns />} />
        <Route path="/shipping" element={<Shipping />} />
        <Route path="/faq" element={<FAQ />} />
      </Route>

      {/* Auth pages - unified coin flip auth page */}
      <Route path="/login" element={<ProtectedRoute requireGuest><AuthPage /></ProtectedRoute>} />
      <Route path="/register" element={<ProtectedRoute requireGuest><AuthPage /></ProtectedRoute>} />
      <Route path="/auth" element={<ProtectedRoute requireGuest><AuthPage /></ProtectedRoute>} />
      <Route path="/forgot-password" element={<ProtectedRoute requireGuest><ForgotPassword /></ProtectedRoute>} />
      <Route path="/reset-password" element={<ProtectedRoute requireGuest><ResetPassword /></ProtectedRoute>} />
      <Route path="/reset-password/:token" element={<ProtectedRoute requireGuest><ResetPassword /></ProtectedRoute>} />

      {/* Vendor dashboard: vendors only */}
      <Route
        element={
          <ProtectedRoute allowedRoles={["vendor"]}>
            <VendorLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/vendor" element={<VendorDashboard />} />
        <Route path="/vendor/products" element={<Products />} />
        <Route path="/vendor/orders" element={<VendorOrders />} />
        <Route path="/vendor/earnings" element={<VendorEarnings />} />
        <Route path="/vendor/profile" element={<VendorProfile />} />
      </Route>

      {/* Admin panel: admins only */}
      <Route
        element={
          <ProtectedRoute allowedRoles={["admin"]}>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/admin/chats" element={<Chats />} />
        <Route path="/admin/chats/:id" element={<ChatPage />} />
        <Route path="/admin/categories" element={<Categories />} />
        <Route path="/admin/vendors" element={<VendorApprovals />} />
        <Route path="/admin/ads" element={<Ads />} />
        <Route path="/admin/orders" element={<AdminOrders />} />
        <Route path="/admin/returns" element={<AdminReturns />} />
        <Route path="/admin/products" element={<ProductModeration />} />
        <Route path="/admin/users" element={<Users />} />
        <Route path="/admin/settings" element={<Settings />} />
        <Route path="/admin/vendors/manage" element={<Vendors />} />
        <Route path="/admin/coupons" element={<AdminCoupons />} />
        <Route path="/admin/payouts" element={<AdminPayouts />} />
        <Route path="/admin/homepage-layout" element={<HomepageLayoutEditor />} />
      </Route>
      <Route path="*" element={<RoleAwareNotFound />} />
      </Routes>
    </Suspense>
  );
}

export default App;
