package com.poppet.studio.billing;

import android.app.Activity;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryProductDetailsResult;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

@CapacitorPlugin(name = "PopPetBilling")
public class PopPetBillingPlugin extends Plugin implements PurchasesUpdatedListener {

    private static final String TAG = "PopPetBillingPlay";
    public static final String SKU_PRO = "poppet_pro";

    private BillingClient billingClient;
    private boolean isConnecting = false;
    private boolean hasSyncedFromStore = false;
    private boolean isProUnlocked = false;

    private ProductDetails cachedProductDetails = null;
    private String selectedOfferToken = null;
    private String localizedPrice = "";
    private String productTitle = "PopPet Pro";
    private String productDescription = "";

    private final List<Runnable> pendingConnectSuccess = new ArrayList<>();
    private final List<ConnectionErrorCallback> pendingConnectErrors = new ArrayList<>();

    private PluginCall pendingPurchaseCall = null;
    private PluginCall pendingRestoreCall = null;

    private interface ConnectionErrorCallback {
        void onError(String message);
    }

    @Override
    public void load() {
        super.load();
        ensureBillingClient();
        ensureConnected(() -> {
            queryProductDetailsInternal(null);
            queryPurchasesInternal(null);
        }, err -> Log.w(TAG, "Initial Play Billing connection deferred: " + err));
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (billingClient != null && billingClient.isReady()) {
            queryPurchasesInternal(null);
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (billingClient != null) {
            try {
                billingClient.endConnection();
            } catch (Exception e) {
                Log.w(TAG, "Error ending BillingClient connection", e);
            }
            billingClient = null;
        }
        super.handleOnDestroy();
    }

    private synchronized void ensureBillingClient() {
        if (billingClient == null && getContext() != null) {
            billingClient = BillingClient.newBuilder(getContext())
                .setListener(this)
                .enablePendingPurchases(
                    PendingPurchasesParams.newBuilder()
                        .enableOneTimeProducts()
                        .build()
                )
                .enableAutoServiceReconnection()
                .build();
        }
    }

    private synchronized void ensureConnected(
        @Nullable Runnable onConnected,
        @Nullable ConnectionErrorCallback onError
    ) {
        ensureBillingClient();
        if (billingClient == null) {
            if (onError != null) {
                onError.onError("Android context unavailable for Play Billing.");
            }
            return;
        }

        if (billingClient.isReady()) {
            if (onConnected != null) {
                onConnected.run();
            }
            return;
        }

        if (onConnected != null) {
            pendingConnectSuccess.add(onConnected);
        }
        if (onError != null) {
            pendingConnectErrors.add(onError);
        }

        if (isConnecting) {
            return;
        }
        isConnecting = true;

        billingClient.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(@NonNull BillingResult billingResult) {
                List<Runnable> successCopy;
                List<ConnectionErrorCallback> errorCopy;
                synchronized (PopPetBillingPlugin.this) {
                    isConnecting = false;
                    successCopy = new ArrayList<>(pendingConnectSuccess);
                    errorCopy = new ArrayList<>(pendingConnectErrors);
                    pendingConnectSuccess.clear();
                    pendingConnectErrors.clear();
                }

                if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                    Log.d(TAG, "Google Play Billing connected.");
                    for (Runnable r : successCopy) {
                        r.run();
                    }
                } else {
                    String msg = "Billing setup failed (" + billingResult.getResponseCode() + "): "
                        + billingResult.getDebugMessage();
                    Log.w(TAG, msg);
                    for (ConnectionErrorCallback cb : errorCopy) {
                        cb.onError(msg);
                    }
                }
            }

            @Override
            public void onBillingServiceDisconnected() {
                synchronized (PopPetBillingPlugin.this) {
                    isConnecting = false;
                }
                Log.w(TAG, "Google Play Billing service disconnected.");
            }
        });
    }

    @PluginMethod
    public void initialize(PluginCall call) {
        ensureConnected(() -> {
            queryProductDetailsInternal(null);
            queryPurchasesInternal(null);
        }, err -> Log.w(TAG, "Play Billing initialize connection warning: " + err));

        JSObject ret = new JSObject();
        ret.put("store", "play");
        ret.put("syncedFromStore", hasSyncedFromStore);
        if (hasSyncedFromStore) {
            ret.put("isPro", isProUnlocked);
        }
        ret.put("price", localizedPrice);
        call.resolve(ret);
    }

    @PluginMethod
    public void getProductInfo(PluginCall call) {
        ensureConnected(() -> queryProductDetailsInternal(() -> {
            JSObject ret = new JSObject();
            ret.put("sku", SKU_PRO);
            ret.put("price", localizedPrice);
            ret.put("title", productTitle);
            ret.put("description", productDescription);
            ret.put("isPro", isProUnlocked);
            call.resolve(ret);
        }), err -> {
            JSObject ret = new JSObject();
            ret.put("sku", SKU_PRO);
            ret.put("price", localizedPrice);
            ret.put("title", productTitle);
            ret.put("description", productDescription);
            ret.put("isPro", isProUnlocked);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void purchasePro(PluginCall call) {
        synchronized (this) {
            if (pendingPurchaseCall != null) {
                call.reject("A purchase is already in progress.");
                return;
            }
            pendingPurchaseCall = call;
        }

        ensureConnected(() -> {
            if (cachedProductDetails != null) {
                launchBillingFlowForCachedProduct();
            } else {
                queryProductDetailsInternal(() -> {
                    if (cachedProductDetails != null) {
                        launchBillingFlowForCachedProduct();
                    } else {
                        rejectPendingPurchase("Product " + SKU_PRO + " is not available on Google Play.");
                    }
                });
            }
        }, this::rejectPendingPurchase);
    }

    @PluginMethod
    public void restorePurchases(PluginCall call) {
        synchronized (this) {
            if (pendingRestoreCall != null) {
                call.reject("Restore is already in progress.");
                return;
            }
            pendingRestoreCall = call;
        }

        ensureConnected(() -> queryPurchasesInternal(null), err -> {
            synchronized (this) {
                if (pendingRestoreCall != null) {
                    pendingRestoreCall.reject(err);
                    pendingRestoreCall = null;
                }
            }
        });
    }

    private void queryProductDetailsInternal(@Nullable Runnable onDone) {
        if (billingClient == null || !billingClient.isReady()) {
            if (onDone != null) onDone.run();
            return;
        }

        QueryProductDetailsParams.Product product = QueryProductDetailsParams.Product.newBuilder()
            .setProductId(SKU_PRO)
            .setProductType(BillingClient.ProductType.INAPP)
            .build();

        QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
            .setProductList(Collections.singletonList(product))
            .build();

        billingClient.queryProductDetailsAsync(params, (billingResult, queryProductDetailsResult) -> {
            if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK
                && queryProductDetailsResult != null) {
                List<ProductDetails> list = queryProductDetailsResult.getProductDetailsList();
                if (list != null) {
                    for (ProductDetails pd : list) {
                        if (SKU_PRO.equals(pd.getProductId())) {
                            cachedProductDetails = pd;
                            productTitle = pd.getTitle() != null ? pd.getTitle() : "PopPet Pro";
                            productDescription = pd.getDescription() != null ? pd.getDescription() : "";

                            String price = "";
                            String offerToken = null;
                            List<ProductDetails.OneTimePurchaseOfferDetails> offers =
                                pd.getOneTimePurchaseOfferDetailsList();
                            if (offers != null && !offers.isEmpty()) {
                                ProductDetails.OneTimePurchaseOfferDetails firstOffer = offers.get(0);
                                if (firstOffer != null) {
                                    price = firstOffer.getFormattedPrice();
                                    offerToken = firstOffer.getOfferToken();
                                }
                            } else {
                                ProductDetails.OneTimePurchaseOfferDetails singleOffer =
                                    pd.getOneTimePurchaseOfferDetails();
                                if (singleOffer != null) {
                                    price = singleOffer.getFormattedPrice();
                                    offerToken = singleOffer.getOfferToken();
                                }
                            }

                            localizedPrice = price != null ? price : "";
                            selectedOfferToken = (offerToken != null && !offerToken.isEmpty()) ? offerToken : null;

                            Log.d(TAG, "Loaded Play SKU " + SKU_PRO + " price=" + localizedPrice);

                            JSObject event = new JSObject();
                            event.put("sku", SKU_PRO);
                            event.put("price", localizedPrice);
                            event.put("title", productTitle);
                            notifyListeners("productUpdated", event);
                            break;
                        }
                    }
                }
            } else {
                Log.w(TAG, "queryProductDetailsAsync failed (" + billingResult.getResponseCode() + "): "
                    + billingResult.getDebugMessage());
            }

            if (onDone != null) {
                onDone.run();
            }
        });
    }

    private void launchBillingFlowForCachedProduct() {
        Activity activity = getActivity();
        if (activity == null || billingClient == null || !billingClient.isReady() || cachedProductDetails == null) {
            rejectPendingPurchase("Activity or Play Billing client unavailable.");
            return;
        }

        BillingFlowParams.ProductDetailsParams.Builder pdParamsBuilder =
            BillingFlowParams.ProductDetailsParams.newBuilder()
                .setProductDetails(cachedProductDetails);

        if (selectedOfferToken != null && !selectedOfferToken.isEmpty()) {
            pdParamsBuilder.setOfferToken(selectedOfferToken);
        }

        BillingFlowParams flowParams = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(Collections.singletonList(pdParamsBuilder.build()))
            .build();

        activity.runOnUiThread(() -> {
            if (billingClient == null) {
                rejectPendingPurchase("BillingClient destroyed.");
                return;
            }
            BillingResult launchResult = billingClient.launchBillingFlow(activity, flowParams);
            if (launchResult.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                rejectPendingPurchase("Could not launch Play Billing flow ("
                    + launchResult.getResponseCode() + "): " + launchResult.getDebugMessage());
            }
        });
    }

    private void queryPurchasesInternal(@Nullable Runnable onSynced) {
        if (billingClient == null || !billingClient.isReady()) {
            if (onSynced != null) onSynced.run();
            return;
        }

        QueryPurchasesParams params = QueryPurchasesParams.newBuilder()
            .setProductType(BillingClient.ProductType.INAPP)
            .build();

        billingClient.queryPurchasesAsync(params, (billingResult, purchases) -> {
            if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                boolean foundPro = false;
                if (purchases != null) {
                    for (Purchase purchase : purchases) {
                        if (purchase.getProducts().contains(SKU_PRO)) {
                            int state = purchase.getPurchaseState();
                            if (state == Purchase.PurchaseState.PURCHASED) {
                                foundPro = true;
                                acknowledgeIfNeeded(purchase, null);
                            } else if (state == Purchase.PurchaseState.PENDING) {
                                Log.d(TAG, "Found pending purchase for " + SKU_PRO);
                            }
                        }
                    }
                }

                isProUnlocked = foundPro;
                hasSyncedFromStore = true;

                JSObject event = new JSObject();
                event.put("isPro", isProUnlocked);
                event.put("syncedFromStore", true);
                notifyListeners("entitlementUpdated", event);

                synchronized (this) {
                    if (pendingRestoreCall != null) {
                        JSObject ret = new JSObject();
                        ret.put("isPro", isProUnlocked);
                        ret.put("restored", isProUnlocked);
                        ret.put("syncedFromStore", true);
                        pendingRestoreCall.resolve(ret);
                        pendingRestoreCall = null;
                    }
                }
            } else {
                String msg = "Restore failed (" + billingResult.getResponseCode() + "): "
                    + billingResult.getDebugMessage();
                Log.w(TAG, msg);
                synchronized (this) {
                    if (pendingRestoreCall != null) {
                        pendingRestoreCall.reject(msg);
                        pendingRestoreCall = null;
                    }
                }
            }

            if (onSynced != null) {
                onSynced.run();
            }
        });
    }

    @Override
    public void onPurchasesUpdated(@NonNull BillingResult billingResult, @Nullable List<Purchase> purchases) {
        int code = billingResult.getResponseCode();
        Log.d(TAG, "onPurchasesUpdated code=" + code + " msg=" + billingResult.getDebugMessage());

        if (code == BillingClient.BillingResponseCode.OK && purchases != null) {
            Purchase matched = null;
            for (Purchase p : purchases) {
                if (p.getProducts().contains(SKU_PRO)) {
                    matched = p;
                    break;
                }
            }
            if (matched == null) {
                rejectPendingPurchase("Purchased product list did not include " + SKU_PRO);
                return;
            }

            int state = matched.getPurchaseState();
            if (state == Purchase.PurchaseState.PURCHASED) {
                acknowledgeIfNeeded(matched, success -> {
                    if (success) {
                        isProUnlocked = true;
                        resolvePendingPurchaseSuccess("PURCHASED");
                    } else {
                        rejectPendingPurchase("Purchase completed but acknowledgment failed. Please tap Restore purchases.");
                    }
                });
            } else if (state == Purchase.PurchaseState.PENDING) {
                resolvePendingPurchasePending();
            } else {
                rejectPendingPurchase("Purchase in unspecified state (" + state + ")");
            }
            return;
        }

        if (code == BillingClient.BillingResponseCode.USER_CANCELED) {
            rejectPendingPurchase("Purchase cancelled by user.");
            return;
        }

        if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
            queryPurchasesInternal(() -> {
                if (isProUnlocked) {
                    resolvePendingPurchaseSuccess("ITEM_ALREADY_OWNED");
                } else {
                    rejectPendingPurchase("Item already owned, but active entitlement could not be verified.");
                }
            });
            return;
        }

        rejectPendingPurchase("Play Billing error (" + code + "): " + billingResult.getDebugMessage());
    }

    private interface AckCallback {
        void onResult(boolean success);
    }

    private void acknowledgeIfNeeded(@NonNull Purchase purchase, @Nullable AckCallback callback) {
        if (purchase.isAcknowledged()) {
            if (callback != null) callback.onResult(true);
            return;
        }
        if (billingClient == null || !billingClient.isReady()) {
            if (callback != null) callback.onResult(false);
            return;
        }

        AcknowledgePurchaseParams params = AcknowledgePurchaseParams.newBuilder()
            .setPurchaseToken(purchase.getPurchaseToken())
            .build();

        billingClient.acknowledgePurchase(params, billingResult -> {
            boolean ok = billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK;
            if (!ok) {
                Log.w(TAG, "acknowledgePurchase failed (" + billingResult.getResponseCode() + "): "
                    + billingResult.getDebugMessage());
            } else {
                Log.d(TAG, "Purchase acknowledged for " + SKU_PRO);
            }
            if (callback != null) {
                callback.onResult(ok);
            }
        });
    }

    private void resolvePendingPurchaseSuccess(String status) {
        hasSyncedFromStore = true;
        JSObject event = new JSObject();
        event.put("isPro", true);
        event.put("syncedFromStore", true);
        notifyListeners("entitlementUpdated", event);

        synchronized (this) {
            if (pendingPurchaseCall != null) {
                JSObject ret = new JSObject();
                ret.put("isPro", true);
                ret.put("status", status);
                ret.put("syncedFromStore", true);
                pendingPurchaseCall.resolve(ret);
                pendingPurchaseCall = null;
            }
        }
    }

    private void resolvePendingPurchasePending() {
        synchronized (this) {
            if (pendingPurchaseCall != null) {
                JSObject ret = new JSObject();
                ret.put("isPro", false);
                ret.put("pending", true);
                ret.put("status", "PENDING");
                pendingPurchaseCall.resolve(ret);
                pendingPurchaseCall = null;
            }
        }
    }

    private void rejectPendingPurchase(String message) {
        synchronized (this) {
            if (pendingPurchaseCall != null) {
                pendingPurchaseCall.reject(message);
                pendingPurchaseCall = null;
            }
        }
    }
}
