'use client';

import React, { createContext, useContext, useState, useEffect, useMemo, ReactNode } from 'react';
import { useSession } from 'next-auth/react';
import {
  Product,
  Category,
  CartItem,
  Order,
OrderItem,
  Customer,
  Review,
  DiscountCode,
  AdminTab,
  CurrencyCode,
  OrderStatus,
  Address
} from '../types';
import {
  INITIAL_PRODUCTS,
  INITIAL_CATEGORIES,
  INITIAL_REVIEWS,
} from '../data/initialData';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  message: string;
}

export interface StoreContextType {
  // Navigation & View Selection State
  selectedProductId: string | null;
  setSelectedProductId: (id: string | null) => void;
  selectedCategory: string | null;
  setSelectedCategory: (category: string | null) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  adminTab: AdminTab;
  setAdminTab: (tab: AdminTab) => void;
  isCartDrawerOpen: boolean;
  setIsCartDrawerOpen: (open: boolean) => void;
  quickViewProduct: Product | null;
  setQuickViewProduct: (product: Product | null) => void;

  // Currency
  currency: CurrencyCode;
  setCurrency: (code: CurrencyCode) => void;
  formatPrice: (amountInUSD: number) => string;

  // Products
  products: Product[];
  addProduct: (
  product: Omit<Product, 'id' | 'createdAt'>
) => Promise<Product | null>;
  updateProduct: (id: string, updates: Partial<Product>) => void;
  deleteProduct: (id: string) => void;
  updateStock: (id: string, newStock: number) => void;
  categories: Category[];

  // Cart
  cart: CartItem[];
  addToCart: (product: Product, quantity?: number, selectedColor?: string, selectedSize?: string) => void;
  updateCartQuantity: (itemId: string, quantity: number) => void;
  removeFromCart: (itemId: string) => void;
  clearCart: () => void;
  cartSubtotal: number;
  cartCount: number;
  freeShippingThreshold: number;
  hasPhysicalItems: boolean;
  hasDigitalItems: boolean;
  isDigitalOnly: boolean;

  // Discounts
  appliedDiscount: DiscountCode | null;
  applyDiscountCode: (code: string) => { success: boolean; message: string };
  removeDiscountCode: () => void;
  discountAmount: number;
  taxAmount: number;
  shippingAmount: number;
  cartTotal: number;

  // Wishlist
  wishlist: string[];
  toggleWishlist: (productId: string) => void;
  isInWishlist: (productId: string) => boolean;
  clearWishlist: () => void;

  // Orders
  orders: Order[];
  createCheckoutSession: (input: {
    shippingAddress: Address;
    notes?: string;
    idempotencyKey: string;
  }) => Promise<string | null>;
  updateOrderStatus: (orderId: string, status: OrderStatus, trackingNumber?: string, carrier?: string) => void;
  recentOrder: Order | null;
  setRecentOrder: (order: Order | null) => void;

  // Reviews
  reviews: Review[];
  getProductReviews: (productId: string) => Review[];
  addReview: (review: Omit<Review, 'id' | 'date'>) => void;

  // Customers & User
  customers: Customer[];
  currentUser: Customer;
  setCurrentUser: (customer: Customer) => void;
  updateCustomerProfile: (updates: Partial<Customer>) => void;

  // Toasts / Notifications
  toasts: ToastMessage[];
  addToast: (type: ToastMessage['type'], title: string, message: string) => void;
  removeToast: (id: string) => void;

  // Utilities
  resetToSampleData: () => void;
}

const CURRENCY_RATES: Record<CurrencyCode, { symbol: string; rate: number; prefix: boolean }> = {
  USD: { symbol: '$', rate: 1.0, prefix: true },
  EUR: { symbol: 'â‚¬', rate: 0.92, prefix: false },
  GBP: { symbol: 'Â£', rate: 0.79, prefix: true },
  AED: { symbol: 'AED ', rate: 3.67, prefix: true },
  CAD: { symbol: 'CA$', rate: 1.36, prefix: true },
};

const StoreContext = createContext<StoreContextType | undefined>(undefined);

const EMPTY_CUSTOMER: Customer = {
  id: '',
  name: '',
  email: '',
  phone: '',
  joinedDate: '',
  totalOrders: 0,
  totalSpent: 0,
  status: 'active',
};

export const StoreProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { data: session } = useSession();
  const sessionUserId = session?.user?.id;
  const sessionCustomerId = session?.user?.customerId;
  const sessionRole = session?.user?.role;
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [adminTab, setAdminTab] = useState<AdminTab>('dashboard');
  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState<boolean>(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [hasHydrated, setHasHydrated] = useState<boolean>(false);

  // Currency persistence
  const [currency, setCurrencyState] = useState<CurrencyCode>('USD');

  const setCurrency = (code: CurrencyCode) => {
    setCurrencyState(code);
    try {
      localStorage.setItem('shattaan_currency', code);
    } catch (e) {
      console.error(e);
    }
  };

  // Persistence - Products
  const [products, setProducts] = useState<Product[]>(INITIAL_PRODUCTS);
  const categories = INITIAL_CATEGORIES;

  // Persistence - Cart
  const [cart, setCart] = useState<CartItem[]>([]);

  // Persistence - Wishlist (array of product IDs)
  const [wishlist, setWishlist] = useState<string[]>(['sht-001', 'sht-002']);

  // Persistence - Orders
  const [orders, setOrders] = useState<Order[]>([]);

  // Persistence - Customers
  const [customers, setCustomers] = useState<Customer[]>([]);

  // Persistence - Reviews
  const [reviews, setReviews] = useState<Review[]>(INITIAL_REVIEWS);

  // Current User
  const [currentUser, setCurrentUser] = useState<Customer>(EMPTY_CUSTOMER);
  const [recentOrder, setRecentOrder] = useState<Order | null>(null);
  const [appliedDiscount, setAppliedDiscount] = useState<DiscountCode | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Hydration effect: Load stored data on client mount to prevent SSR mismatch
  useEffect(() => {
    setHasHydrated(true);
    try {
      const savedCurrency = localStorage.getItem('shattaan_currency');
      const validCurrencies: CurrencyCode[] = ['USD', 'EUR', 'GBP', 'AED', 'CAD'];
      if (savedCurrency && validCurrencies.includes(savedCurrency as CurrencyCode)) {
        setCurrencyState(savedCurrency as CurrencyCode);
      }

      const savedWishlist = localStorage.getItem('shattaan_wishlist');
      if (savedWishlist) {
        setWishlist(JSON.parse(savedWishlist));
      }

      const savedCart = localStorage.getItem('shattaan_cart');
      if (savedCart) {
        setCart(JSON.parse(savedCart));
      }

      const savedProducts = localStorage.getItem('shattaan_products');
      if (savedProducts) {
        const parsed: Product[] = JSON.parse(savedProducts);
        const migrated = parsed.map((p) => {
          if (!p.type) {
            const matched = INITIAL_PRODUCTS.find((init) => init.id === p.id);
            return {
              ...p,
              type: (matched?.type || 'physical') as Product['type'],
              digitalDetails: p.digitalDetails || matched?.digitalDetails,
              physicalDetails: p.physicalDetails || matched?.physicalDetails,
            };
          }
          return p;
        });
        const existingIds = new Set(migrated.map((p) => p.id));
        const missingInitial = INITIAL_PRODUCTS.filter((init) => !existingIds.has(init.id));
        setProducts([...migrated, ...missingInitial]);

            }

      const savedReviews = localStorage.getItem('shattaan_reviews');
      if (savedReviews) {
        setReviews(JSON.parse(savedReviews));
      }
    } catch (e) {
      console.error(e);
    }
  }, []);
  // Load products from the real PostgreSQL database
  useEffect(() => {
    if (!hasHydrated) return;

    let cancelled = false;

    const loadDatabaseProducts = async () => {
      try {
        const response = await fetch('/api/products', {
          cache: 'no-store',
        });

        if (!response.ok) {
          throw new Error(`Products API returned ${response.status}`);
        }

        const databaseProducts: Product[] = await response.json();

        if (!cancelled && databaseProducts.length > 0) {
          setProducts(databaseProducts);
        }
      } catch (error) {
        console.error('Failed to load database products:', error);
      }
    };

    loadDatabaseProducts();

    return () => {
      cancelled = true;
    };
  }, [hasHydrated, session?.user]);
// Load orders from the real PostgreSQL database
// Load orders from the real PostgreSQL database
useEffect(() => {
  if (!hasHydrated) return;

  // Clear account-scoped data immediately when the active session changes.
  setOrders([]);
  setRecentOrder(null);
  if (!sessionUserId) return;

  let cancelled = false;

  const loadDatabaseOrders = async () => {
    try {
      const response = await fetch(
        sessionRole === 'ADMIN' ? '/api/admin/orders' : '/api/orders/me',
        { cache: 'no-store' }
      );
      if (!response.ok) {
        throw new Error(`Orders API returned ${response.status}`);
      }

      const databaseOrders = await response.json();

      const mappedOrders: Order[] = databaseOrders.map((order: any) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        date: order.createdAt ?? order.date ?? new Date().toISOString(),
        customer: {
          id: order.customer?.id ?? sessionCustomerId ?? undefined,
          name: order.customer?.name ?? session?.user?.name ?? '',
          email: order.customer?.email ?? session?.user?.email ?? '',
          phone: order.customer?.phone ?? '',
          shippingAddress: order.shippingAddress,
          billingAddress: order.billingAddress ?? undefined,
        },
        items: (order.items ?? []).map((item: any) => ({
          productId: item.productId,
          title: item.title,
          price: Number(item.price),
          image: item.image,
          selectedColor: item.selectedColor ?? undefined,
          selectedSize: item.selectedSize ?? undefined,
          quantity: item.quantity,
          isDigital: item.isDigital ?? false,
          downloadUrl: item.downloadUrl ?? undefined,
        })),
        subtotal: Number(order.subtotal),
        discount: Number(order.discount),
        shippingFee: Number(order.shippingFee),
        tax: Number(order.tax),
        total: Number(order.total),
        appliedPromoCode: order.appliedPromoCode ?? undefined,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        fulfillmentStatus: order.fulfillmentStatus,
        trackingNumber: order.trackingNumber ?? undefined,
        trackingCarrier: order.trackingCarrier ?? undefined,
        estimatedDeliveryDate: order.estimatedDeliveryDate ? String(order.estimatedDeliveryDate).split('T')[0] : undefined,
        notes: order.notes ?? undefined,
      }));

      if (!cancelled) {
        setOrders(mappedOrders);
      }
    } catch (error) {
      console.error('Failed to load database orders:', error);
    }
  };

  loadDatabaseOrders();

  return () => {
    cancelled = true;
  };
}, [hasHydrated, sessionUserId, sessionCustomerId, sessionRole, session?.user?.name, session?.user?.email]);
  // Sync to local storage only after hydration
  // Load the signed-in customer's database profile
useEffect(() => {
  if (!hasHydrated) return;

  setCurrentUser(EMPTY_CUSTOMER);
  if (!sessionCustomerId) return;

  let cancelled = false;

  const loadDatabaseCustomer = async () => {
    try {
      const response = await fetch('/api/customer/me', {
        cache: 'no-store',
      });

      if (response.status === 404) return;

if (!response.ok) {
  throw new Error(`Customer API returned ${response.status}`);
}

const databaseCustomer = await response.json();

      if (!cancelled && databaseCustomer) {
        const defaultAddress = databaseCustomer.addresses?.[0];
        setCurrentUser({
          id: databaseCustomer.id,
          name: databaseCustomer.name,
          email: databaseCustomer.email,
          phone: databaseCustomer.phone,
          joinedDate: databaseCustomer.joinedDate,
          totalOrders: databaseCustomer.totalOrders,
          totalSpent: Number(databaseCustomer.totalSpent),
          status: databaseCustomer.status,
          defaultAddress: defaultAddress
            ? {
                fullName: defaultAddress.fullName,
                addressLine1: defaultAddress.addressLine1,
                addressLine2: defaultAddress.addressLine2 ?? undefined,
                city: defaultAddress.city,
                state: defaultAddress.state,
                postalCode: defaultAddress.postalCode,
                country: defaultAddress.country,
                phone: defaultAddress.phone,
              }
            : undefined,
        });
      }
    } catch (error) {
      console.error('Failed to load database customer:', error);
    }
  };

  loadDatabaseCustomer();

  return () => {
    cancelled = true;
  };
}, [hasHydrated, sessionCustomerId]);

  useEffect(() => {
    if (!hasHydrated || sessionRole !== 'ADMIN') {
      setCustomers([]);
      return;
    }

    let cancelled = false;
    fetch('/api/admin/customers', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Customers API returned ${response.status}`);
        return response.json();
      })
      .then((data: Customer[]) => {
        if (!cancelled) setCustomers(data);
      })
      .catch((error) => console.error('Failed to load admin customers:', error));

    return () => { cancelled = true; };
  }, [hasHydrated, sessionUserId, sessionRole]);

  useEffect(() => {
    if (!hasHydrated) return;
    try {
      localStorage.setItem('shattaan_products', JSON.stringify(products));
    } catch (e) {
      console.error(e);
    }
  }, [products, hasHydrated]);

  useEffect(() => {
    if (!hasHydrated) return;
    try {
      localStorage.setItem('shattaan_cart', JSON.stringify(cart));
    } catch (e) {
      console.error(e);
    }
  }, [cart, hasHydrated]);

  useEffect(() => {
    if (!hasHydrated) return;
    try {
      localStorage.setItem('shattaan_wishlist', JSON.stringify(wishlist));
    } catch (e) {
      console.error(e);
    }
  }, [wishlist, hasHydrated]);

  
  useEffect(() => {
    if (!hasHydrated) return;
    try {
      localStorage.setItem('shattaan_reviews', JSON.stringify(reviews));
    } catch (e) {
      console.error(e);
    }
  }, [reviews, hasHydrated]);

  // Toast manager
  const addToast = (type: ToastMessage['type'], title: string, message: string) => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, type, title, message }]);
    setTimeout(() => {
      removeToast(id);
    }, 4000);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Price Formatter
  const formatPrice = (amountInUSD: number): string => {
    const config = CURRENCY_RATES[currency];
    const converted = amountInUSD * config.rate;
    const formatted = converted.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return config.prefix ? `${config.symbol}${formatted}` : `${formatted} ${config.symbol}`;
  };

  // Product CRUD
  const addProduct = async (
  newProdData: Omit<Product, 'id' | 'createdAt'>
): Promise<Product | null> => {
  try {
    const response = await fetch('/api/products', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(newProdData),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Failed to create product');
    }

    const newProduct: Product = {
      ...data,
      category: data.category?.id ?? newProdData.category,
      createdAt: data.createdAt ?? new Date().toISOString(),
    };

    setProducts((prev) => [newProduct, ...prev]);

    addToast(
      'success',
      'Product Created',
      `"${newProduct.title}" was added to the catalog.`
    );

    return newProduct;
  } catch (error) {
    console.error('Failed to create product:', error);

    addToast(
      'error',
      'Product Creation Failed',
      error instanceof Error
        ? error.message
        : 'The product could not be saved.'
    );

    return null;
  }
};

  const updateProduct = async (
  id: string,
  updates: Partial<Product>
): Promise<void> => {
  try {
    const response = await fetch(`/api/products/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(updates),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Failed to update product');
    }

    const updatedProduct: Product = {
      ...data,
      category: data.category?.id ?? updates.category,
      createdAt: data.createdAt ?? new Date().toISOString(),
    };

    setProducts((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...updatedProduct } : p))
    );

    addToast(
      'success',
      'Product Updated',
      'Changes were saved successfully.'
    );
  } catch (error) {
    console.error('Failed to update product:', error);

    addToast(
      'error',
      'Product Update Failed',
      error instanceof Error
        ? error.message
        : 'The product could not be updated.'
    );
  }
};

  const deleteProduct = async (id: string): Promise<void> => {
  try {
    const response = await fetch(`/api/products/${id}`, {
      method: 'DELETE',
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Failed to delete product');
    }

    const prod = products.find((p) => p.id === id);

    setProducts((prev) => prev.filter((p) => p.id !== id));

    // Also remove from cart & wishlist if deleted
    setCart((prev) => prev.filter((item) => item.productId !== id));
    setWishlist((prev) => prev.filter((wId) => wId !== id));

    addToast(
      'info',
      'Product Removed',
      `"${prod?.title || 'Product'}" has been deleted.`
    );
  } catch (error) {
    console.error('Failed to delete product:', error);

    addToast(
      'error',
      'Product Deletion Failed',
      error instanceof Error
        ? error.message
        : 'The product could not be deleted.'
    );
  }
};

  const updateStock = async (
  id: string,
  newStock: number
): Promise<void> => {
  try {
    const response = await fetch(`/api/products/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        stock: Math.max(0, newStock),
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Failed to update inventory');
    }

    setProducts((prev) =>
      prev.map((p) =>
        p.id === id
          ? { ...p, stock: Math.max(0, newStock) }
          : p
      )
    );

    addToast(
      'info',
      'Inventory Adjusted',
      `Stock level updated to ${Math.max(0, newStock)} units.`
    );
  } catch (error) {
    console.error('Failed to update inventory:', error);

    addToast(
      'error',
      'Inventory Update Failed',
      error instanceof Error
        ? error.message
        : 'The stock level could not be updated.'
    );
  }
};

  // Cart operations
  const addToCart = (
    product: Product,
    quantity: number = 1,
    selectedColor?: string,
    selectedSize?: string
  ) => {
    if (product.stock <= 0) {
      addToast('error', 'Out of Stock', 'This item is currently unavailable.');
      return;
    }

    const defaultColor = selectedColor || product.colors?.[0]?.name;
    const defaultSize = selectedSize || product.sizes?.[0];
    const selectedColorVariant = product.colors?.find((color) => color.name === defaultColor);
    const cartImage = selectedColorVariant?.images?.[0] || product.images?.[0] || '';
    const cartItemId = `${product.id}-${defaultColor || 'default'}-${defaultSize || 'default'}`;

    setCart((prevCart) => {
      const existing = prevCart.find((item) => item.id === cartItemId);
      if (existing) {
        const nextQty = Math.min(existing.quantity + quantity, product.stock);
        return prevCart.map((item) =>
          item.id === cartItemId ? { ...item, quantity: nextQty, image: cartImage } : item
        );
      } else {
        const newItem: CartItem = {
          id: cartItemId,
          productId: product.id,
          title: product.title,
          price: product.price,
          compareAtPrice: product.compareAtPrice,
          image: cartImage,
          selectedColor: defaultColor,
          selectedSize: defaultSize,
          quantity: Math.min(quantity, product.stock),
          maxStock: product.stock,
        };
        return [...prevCart, newItem];
      }
    });

    addToast(
      'success',
      'Added to Bag',
      `${quantity}x ${product.title} (${defaultColor || 'Standard'}) added to your bag.`
    );
    setIsCartDrawerOpen(true);
  };

  const updateCartQuantity = (itemId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(itemId);
      return;
    }
    setCart((prev) =>
      prev.map((item) => {
        if (item.id === itemId) {
          const validQty = Math.min(quantity, item.maxStock);
          return { ...item, quantity: validQty };
        }
        return item;
      })
    );
  };

  const removeFromCart = (itemId: string) => {
    setCart((prev) => prev.filter((item) => item.id !== itemId));
    addToast('info', 'Item Removed', 'The item was removed from your shopping bag.');
  };

  const clearCart = () => {
    setCart([]);
  };

  // Cart Calculations
  const cartSubtotal = useMemo(() => {
    return cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  }, [cart]);

  const cartCount = useMemo(() => {
    return cart.reduce((sum, item) => sum + item.quantity, 0);
  }, [cart]);

  const freeShippingThreshold = 250;

  // Determine physical vs digital items in cart
  const hasPhysicalItems = useMemo(() => {
    return cart.some((item) => {
      const prod = products.find((p) => p.id === item.productId);
      return !prod || prod.type !== 'digital';
    });
  }, [cart, products]);

  const hasDigitalItems = useMemo(() => {
    return cart.some((item) => {
      const prod = products.find((p) => p.id === item.productId);
      return prod?.type === 'digital';
    });
  }, [cart, products]);

  const isDigitalOnly = useMemo(() => {
    return cart.length > 0 && !hasPhysicalItems;
  }, [cart, hasPhysicalItems]);

  // Promotions are disabled until they are validated and priced server-side.
  const discountAmount = 0;

  const applyDiscountCode = (_inputCode: string): { success: boolean; message: string } => ({
    success: false,
    message: 'Promotional codes are temporarily unavailable during test checkout.',
  });

  const removeDiscountCode = () => {
    setAppliedDiscount(null);
    addToast('info', 'Promo Removed', 'Discount code has been cleared.');
  };

  const shippingAmount = 0;
  const taxAmount = 0;
  const cartTotal = cartSubtotal;

  // Wishlist operations
  const toggleWishlist = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (wishlist.includes(productId)) {
      setWishlist((prev) => prev.filter((id) => id !== productId));
      addToast('info', 'Wishlist', `Removed "${prod?.title || 'item'}" from your favorites.`);
    } else {
      setWishlist((prev) => [...prev, productId]);
      addToast('success', 'Wishlist', `Added "${prod?.title || 'item'}" to your saved pieces.`);
    }
  };

  const isInWishlist = (productId: string) => wishlist.includes(productId);

  const clearWishlist = () => {
    setWishlist([]);
    try {
      localStorage.removeItem('shattaan_wishlist');
    } catch (e) {
      console.error(e);
    }
    addToast('info', 'Wishlist Cleared', 'All saved items removed.');
  };

  // A browser can request a hosted session, but cannot create or mark an order paid.
const createCheckoutSession = async (input: {
  shippingAddress: Address;
  notes?: string;
  idempotencyKey: string;
}): Promise<string | null> => {
  try {
    const response = await fetch('/api/checkout/session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': input.idempotencyKey,
      },
      body: JSON.stringify({
        items: cart.map((item) => ({
          productId: item.productId,
          selectedColor: item.selectedColor,
          selectedSize: item.selectedSize,
          quantity: item.quantity,
        })),
        shippingAddress: input.shippingAddress,
        notes: input.notes,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Secure checkout could not be started.');
    }
    const checkoutUrl = new URL(data.url);
    if (checkoutUrl.protocol !== 'https:' || checkoutUrl.hostname !== 'checkout.stripe.com') {
      throw new Error('Secure checkout returned an invalid destination.');
    }
    return checkoutUrl.toString();
  } catch (error) {
    addToast(
      'error',
      'Checkout Unavailable',
      error instanceof Error
        ? error.message
        : 'Secure checkout could not be started.'
    );
    return null;
  }
};
    const updateOrderStatus = (
  orderId: string,
  status: OrderStatus,
  trackingNumber?: string,
  carrier?: string
) => {
    setOrders((prev) =>
      prev.map((o) => {
        if (o.id === orderId) {
          return {
            ...o,
            fulfillmentStatus: status,
            ...(trackingNumber ? { trackingNumber } : {}),
            ...(carrier ? { trackingCarrier: carrier } : {}),
          };
        }
        return o;
      })
    );
    addToast('success', 'Order Updated', `Order status updated to "${status.toUpperCase()}".`);
  };

  // Reviews
  const getProductReviews = (productId: string) => {
    return reviews.filter((r) => r.productId === productId);
  };

  const addReview = (newRev: Omit<Review, 'id' | 'date'>) => {
    const rev: Review = {
      ...newRev,
      id: `rev-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      helpfulCount: 1,
    };
    setReviews((prev) => [rev, ...prev]);

    // Recompute product rating
    const prodReviews = [...reviews.filter((r) => r.productId === newRev.productId), rev];
    const avg = prodReviews.reduce((sum, r) => sum + r.rating, 0) / prodReviews.length;
    setProducts((prev) =>
      prev.map((p) =>
        p.id === newRev.productId
          ? {
              ...p,
              rating: Math.round(avg * 10) / 10,
              reviewCount: prodReviews.length,
            }
          : p
      )
    );

    addToast('success', 'Review Submitted', 'Thank you for sharing your experience with SHATTAAN.');
  };

  // Customer profile update
    // Customer profile update
  const updateCustomerProfile = async (updates: Partial<Customer>) => {
    try {
      const requestedEmail = updates.email?.trim().toLowerCase();
      const currentEmail = currentUser.email.trim().toLowerCase();
      const emailChangeRequested = Boolean(requestedEmail && requestedEmail !== currentEmail);

      if (emailChangeRequested) {
        const emailResponse = await fetch('/api/customer/email-change', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: requestedEmail }),
        });
        const emailResult = await emailResponse.json();
        if (!emailResponse.ok) {
          throw new Error(emailResult.error || 'Failed to start email verification.');
        }
      }

      const response = await fetch('/api/customer/me', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: updates.name,
          email: emailChangeRequested ? currentUser.email : updates.email,
          phone: updates.phone,
          defaultAddress: updates.defaultAddress,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Failed to save profile.');
      }

      setCurrentUser((prev) => ({ ...prev, ...result }));
      setCustomers((prev) =>
        prev.map((c) => (c.id === currentUser.id ? { ...c, ...result } : c))
      );

      addToast(
        'success',
        emailChangeRequested ? 'Email Change Requested' : 'Profile Updated',
        emailChangeRequested
          ? 'Your profile was saved. If a verification message arrives, follow it. Check spam or request another link if needed.'
          : 'Your customer account details have been saved.'
      );
    } catch (error) {
      console.error('Failed to update customer profile:', error);
      addToast(
        'error',
        'Save Failed',
        error instanceof Error ? error.message : 'Please try again.'
      );
    }
  };

  // Reset to initial sample data
  const resetToSampleData = () => {
    setProducts(INITIAL_PRODUCTS);
    setOrders([]);
    setCustomers([]);
    setCurrentUser(EMPTY_CUSTOMER);
    setReviews(INITIAL_REVIEWS);
    setCart([]);
    setWishlist(['sht-001', 'sht-002']);
    localStorage.removeItem('shattaan_products');
    localStorage.removeItem('shattaan_reviews');
    localStorage.removeItem('shattaan_cart');
    localStorage.removeItem('shattaan_wishlist');
    addToast('info', 'Store Reset', 'Sample products restored; account data cleared.');
  };

  return (
    <StoreContext.Provider
      value={{
        selectedProductId,
        setSelectedProductId,
        selectedCategory,
        setSelectedCategory,
        searchQuery,
        setSearchQuery,
        adminTab,
        setAdminTab,
        isCartDrawerOpen,
        setIsCartDrawerOpen,
        quickViewProduct,
        setQuickViewProduct,
        currency,
        setCurrency,
        formatPrice,
        products,
        addProduct,
        updateProduct,
        deleteProduct,
        updateStock,
        categories,
        cart,
        addToCart,
        updateCartQuantity,
        removeFromCart,
        clearCart,
        cartSubtotal,
        cartCount,
        freeShippingThreshold,
        hasPhysicalItems,
        hasDigitalItems,
        isDigitalOnly,
        appliedDiscount,
        applyDiscountCode,
        removeDiscountCode,
        discountAmount,
        taxAmount,
        shippingAmount,
        cartTotal,
        wishlist,
        toggleWishlist,
        isInWishlist,
        clearWishlist,
        orders,
        createCheckoutSession,
        updateOrderStatus,
        recentOrder,
        setRecentOrder,
        reviews,
        getProductReviews,
        addReview,
        customers,
        currentUser,
        setCurrentUser,
        updateCustomerProfile,
        toasts,
        addToast,
        removeToast,
        resetToSampleData,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
};
