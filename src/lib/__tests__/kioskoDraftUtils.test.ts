import { describe, it, expect } from "vitest";
import {
  resolveInitialKioskoDraft,
  resolveKioskoSubmissionLocator,
  shouldPersistKioskoDraft,
  type KioskoCartDraft,
} from "../kioskoDraftUtils";

describe("kioskoDraftUtils", () => {
  const sampleItem = {
    productId: "prod-1",
    quantity: 1,
    unitPrice: 19000,
  };

  it("returns clean defaults when no draft exists", () => {
    expect(
      resolveInitialKioskoDraft(null, {
        currentStoreId: "store-rest",
        isDeliveryStore: false,
      }),
    ).toEqual({
      locator: "",
      step: "locator",
      orderNotes: "",
      isDeliveryOrder: false,
      deliveryName: "",
      deliveryAddress: "",
      deliveryPhone: "",
      deliveryFee: 0,
      selectedZoneId: undefined,
      driverId: undefined,
      shouldHydrateItems: false,
    });
  });

  it("forces step to 'locator' when draft has an empty or whitespace locator", () => {
    const poisonedEmptyConfirmDraft: KioskoCartDraft = {
      locator: "",
      step: "confirm",
      orderNotes: "",
      items: [],
    };
    expect(
      resolveInitialKioskoDraft(poisonedEmptyConfirmDraft, {
        currentStoreId: "store-rest",
        isDeliveryStore: false,
      }),
    ).toMatchObject({
      locator: "",
      step: "locator",
      shouldHydrateItems: false,
    });

    const draftWithItemsButNoLocator: KioskoCartDraft = {
      locator: "   ",
      step: "menu",
      orderNotes: "Sin cebolla",
      items: [sampleItem],
    };
    expect(
      resolveInitialKioskoDraft(draftWithItemsButNoLocator, {
        currentStoreId: "store-rest",
        isDeliveryStore: false,
      }),
    ).toMatchObject({
      locator: "",
      step: "locator",
      orderNotes: "Sin cebolla",
      shouldHydrateItems: true,
    });
  });

  it("downgrades empty 'confirm' step to 'menu' when locator is present", () => {
    const draft: KioskoCartDraft = {
      storeId: "store-rest",
      locator: " 36 ",
      step: "confirm",
      orderNotes: "",
      items: [],
    };
    expect(
      resolveInitialKioskoDraft(draft, {
        currentStoreId: "store-rest",
        isDeliveryStore: false,
      }),
    ).toMatchObject({
      locator: "36",
      step: "menu",
      shouldHydrateItems: false,
    });
  });

  it("discards drafts created in another store or incompatible delivery mode", () => {
    const crossStoreDraft: KioskoCartDraft = {
      storeId: "store-domicilios",
      locator: "12",
      step: "menu",
      orderNotes: "",
      items: [sampleItem],
    };
    expect(
      resolveInitialKioskoDraft(crossStoreDraft, {
        currentStoreId: "store-rest",
        isDeliveryStore: false,
      }),
    ).toMatchObject({
      locator: "",
      step: "locator",
      shouldHydrateItems: false,
    });

    const deliveryDraftInRestaurant: KioskoCartDraft = {
      locator: "12",
      step: "confirm",
      orderNotes: "",
      isDeliveryOrder: true,
      deliveryName: "Cliente",
      items: [sampleItem],
    };
    expect(
      resolveInitialKioskoDraft(deliveryDraftInRestaurant, {
        currentStoreId: "store-rest",
        isDeliveryStore: false,
      }),
    ).toMatchObject({
      locator: "",
      step: "locator",
      isDeliveryOrder: false,
      deliveryName: "",
      shouldHydrateItems: false,
    });
  });

  it("prevents persisting an empty cart without locator even when step is 'confirm'", () => {
    expect(
      shouldPersistKioskoDraft({
        cartLength: 0,
        step: "confirm",
        locator: "",
      }),
    ).toBe(false);

    expect(
      shouldPersistKioskoDraft({
        cartLength: 0,
        step: "menu",
        locator: "   ",
      }),
    ).toBe(false);

    expect(
      shouldPersistKioskoDraft({
        cartLength: 0,
        step: "menu",
        locator: "35",
      }),
    ).toBe(true);

    expect(
      shouldPersistKioskoDraft({
        cartLength: 1,
        step: "locator",
        locator: "",
      }),
    ).toBe(true);
  });

  it("resolves trimmed effective locator across normal, delivery, and edit modes", () => {
    expect(
      resolveKioskoSubmissionLocator({
        locator: "  36  ",
        isDeliveryOrder: false,
        editOrderId: null,
        nextDeliveryLocator: "",
      }),
    ).toBe("36");

    expect(
      resolveKioskoSubmissionLocator({
        locator: "",
        isDeliveryOrder: true,
        editOrderId: null,
        nextDeliveryLocator: "42",
      }),
    ).toBe("42");

    expect(
      resolveKioskoSubmissionLocator({
        locator: "9",
        isDeliveryOrder: true,
        editOrderId: null,
        nextDeliveryLocator: "",
      }),
    ).toBe("9");

    expect(
      resolveKioskoSubmissionLocator({
        locator: " 15 ",
        isDeliveryOrder: true,
        editOrderId: "order-123",
        nextDeliveryLocator: "42",
      }),
    ).toBe("15");
  });
});
