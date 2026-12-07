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
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Collections;
import java.util.List;

@CapacitorPlugin(name = "PopPetBilling")
public class PopPetBillingPlugin extends Plugin implements PurchasesUpdatedListener {

    private static final String TAG = "PopPetBillingPlay";
    public static final String SKU_PRO = "poppet_pro";

    private BillingClient billingClient;
    private ProductDetails cachedProductDetails = null;
    private boolean hasSyncedFromStore = false;
    private boolean isProUnlocked = false;
    private String localizedPrice = "";
    private String productTitle = "PopPet Pro";
    private String productDescription = "";

    private PluginCall pendingPurchaseCall = null;

    @Override
    public void load() {
        super.load();
        ensureBillingClient(null);
    }

    private void ensureBillingClient(@Nullable Runnable onReady) {
        if (getContext() == null) return;
        if (billingClient == null) {
            billingClient = BillingClient.newBuilder(getContext())
                .setListener(this)
                .enablePendingPurchases(
                    PendingPurchasesParams.newBuilder().enableOneTimeProducts().build()
                )
                .build();
        }
        if (billingClient.isReady()) {
            if (onReady != null) onReady.run();
            return;
        }
        billingClient.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(@NonNull BillingResult result) {
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                    Log.d(TAG, "Google Play Billing connected.");
                    queryProductDetailsInternal();
                    queryOwnedPurchasesInternal(null);
                    if (onReady != null) onReady.run();
                } else {
                    Log.w(TAG, "Billing setup failed: " + result.getDebugMessage());
                }
            }

            @Override
            public void onBillingServiceDisconnected() {
                Log.w(TAG, "Google Play Billing disconnected.");
            }
        });
    }

    private void queryProductDetailsInternal() {
        if (billingClient == null || !billingClient.isReady()) return;
        QueryProductDetailsParams.Product product = QueryProductDetailsParams.Product.newBuilder()
            .setProductId(SKU_PRO)
            .setProductType(BillingClient.ProductType.INAPP)
            .build();
        QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
            .setProductList(Collections.singletonList(product))
            .build();

        billingClient.queryProductDetailsAsync(params, (billingResult, productDetailsList) -> {
            if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK
                && productDetailsList != null
                && !productDetailsList.isEmpty()) {
                cachedProductDetails = productDetailsList.get(0);
                productTitle = cachedProductDetails.getName();
                productDescription = cachedProductDetails.getDescription();
                ProductDetails.OneTimePurchaseOfferDetails offer =
                    cachedProductDetails.getOneTimePurchaseOfferDetails();
                if (offer != null && offer.getFormattedPrice() != null) {
                    localizedPrice = offer.getFormattedPrice();
                }

                JSObject event = new JSObject();
                event.put("sku", SKU_PRO);
                event.put("price", localizedPrice);
                event.put("title", productTitle);
                notifyListeners("productUpdated", event);
            }
        });
    }

    private void queryOwnedPurchasesInternal(@Nullable PluginCall restoreCall) {
        if (billingClient == null || !billingClient.isReady()) {
            if (restoreCall != null) {
                restoreCall.reject("Google Play Billing not ready");
            }
            return;
        }
        QueryPurchasesParams params = QueryPurchasesParams.newBuilder()
            .setProductType(BillingClient.ProductType.INAPP)
            .build();

        billingClient.queryPurchasesAsync(params, (billingResult, purchases) -> {
            if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                boolean foundPro = false;
                if (purchases != null) {
                    for (Purchase p : purchases) {
                        if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED
                            && p.getProducts().contains(SKU_PRO)) {
                            foundPro = true;
                            acknowledgeIfNeeded(p);
                        }
                    }
                }
                isProUnlocked = foundPro;
                hasSyncedFromStore = true;

                JSObject event = new JSObject();
                event.put("isPro", isProUnlocked);
                event.put("syncedFromStore", true);
                notifyListeners("entitlementUpdated", event);

                if (restoreCall != null) {
                    JSObject ret = new JSObject();
                    ret.put("isPro", isProUnlocked);
                    ret.put("restored", isProUnlocked);
                    ret.put("syncedFromStore", true);
                    restoreCall.resolve(ret);
                }
            } else if (restoreCall != null) {
                restoreCall.reject("Restore failed: " + billingResult.getDebugMessage());
            }
        });
    }

    private void acknowledgeIfNeeded(Purchase purchase) {
        if (purchase.isAcknowledged() || billingClient == null || !billingClient.isReady()) return;
        AcknowledgePurchaseParams params = AcknowledgePurchaseParams.newBuilder()
            .setPurchaseToken(purchase.getPurchaseToken())
            .build();
        billingClient.acknowledgePurchase(params, result -> {
            if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                Log.d(TAG, "Purchase acknowledged.");
            } else {
                Log.w(TAG, "Acknowledge failed: " + result.getDebugMessage());
            }
        });
    }

    @PluginMethod
    public void initialize(PluginCall call) {
        ensureBillingClient(() -> {
            queryProductDetailsInternal();
            queryOwnedPurchasesInternal(null);
        });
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
        ensureBillingClient(this::queryProductDetailsInternal);
        JSObject ret = new JSObject();
        ret.put("sku", SKU_PRO);
        ret.put("price", localizedPrice);
        ret.put("title", productTitle);
        ret.put("description", productDescription);
        ret.put("isPro", isProUnlocked);
        call.resolve(ret);
    }

    @PluginMethod
    public void purchasePro(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable");
            return;
        }
        if (pendingPurchaseCall != null) {
            call.reject("A purchase is already in progress.");
            return;
        }
        ensureBillingClient(() -> {
            if (cachedProductDetails == null) {
                call.reject("Product details not loaded yet. Please try again.");
                return;
            }
            pendingPurchaseCall = call;
            BillingFlowParams.ProductDetailsParams pdParams =
                BillingFlowParams.ProductDetailsParams.newBuilder()
                    .setProductDetails(cachedProductDetails)
                    .build();
            BillingFlowParams flowParams = BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(Collections.singletonList(pdParams))
                .build();
            BillingResult launchResult = billingClient.launchBillingFlow(activity, flowParams);
            if (launchResult.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                pendingPurchaseCall = null;
                call.reject("Failed to launch billing flow: " + launchResult.getDebugMessage());
            }
        });
    }

    @PluginMethod
    public void restorePurchases(PluginCall call) {
        ensureBillingClient(() -> queryOwnedPurchasesInternal(call));
    }

    @Override
    public void onPurchasesUpdated(@NonNull BillingResult billingResult, @Nullable List<Purchase> purchases) {
        int code = billingResult.getResponseCode();
        if (code == BillingClient.BillingResponseCode.OK && purchases != null) {
            boolean unlocked = false;
            for (Purchase p : purchases) {
                if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED
                    && p.getProducts().contains(SKU_PRO)) {
                    acknowledgeIfNeeded(p);
                    unlocked = true;
                }
            }
            if (unlocked) {
                isProUnlocked = true;
                hasSyncedFromStore = true;
                JSObject event = new JSObject();
                event.put("isPro", true);
                event.put("syncedFromStore", true);
                notifyListeners("entitlementUpdated", event);
                if (pendingPurchaseCall != null) {
                    JSObject ret = new JSObject();
                    ret.put("isPro", true);
                    ret.put("status", "SUCCESSFUL");
                    ret.put("syncedFromStore", true);
                    pendingPurchaseCall.resolve(ret);
                    pendingPurchaseCall = null;
                }
            }
        } else if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
            isProUnlocked = true;
            hasSyncedFromStore = true;
            JSObject event = new JSObject();
            event.put("isPro", true);
            event.put("syncedFromStore", true);
            notifyListeners("entitlementUpdated", event);
            if (pendingPurchaseCall != null) {
                JSObject ret = new JSObject();
                ret.put("isPro", true);
                ret.put("status", "ALREADY_PURCHASED");
                ret.put("syncedFromStore", true);
                pendingPurchaseCall.resolve(ret);
                pendingPurchaseCall = null;
            }
        } else {
            if (pendingPurchaseCall != null) {
                pendingPurchaseCall.reject("Purchase cancelled or failed (" + code + ")");
                pendingPurchaseCall = null;
            }
        }
    }
}
