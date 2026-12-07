import assert from "node:assert/strict";
import test from "node:test";
import Settings from "../models/Settings.js";
import User from "../models/User.js";
import { createVendor } from "./vendorController.js";

function createResponse() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test("admin vendor creation is blocked when vendor registration is disabled", async () => {
  const originalGetSingleton = Settings.getSingleton;
  const originalFindOne = User.findOne;
  Settings.getSingleton = async () => ({ vendorRegistrationEnabled: false });
  User.findOne = async () => {
    assert.fail("Should not check or create users while vendor creation is disabled");
  };

  try {
    const response = createResponse();
    await createVendor(
      {
        body: {
          name: "Test Vendor",
          email: "vendor@example.com",
          password: "password123",
          storeName: "Test Store",
          phone: "977981234567",
        },
      },
      response
    );

    assert.equal(response.statusCode, 403);
    assert.equal(
      response.body.message,
      "Vendor registration is currently disabled by the administrator"
    );
  } finally {
    Settings.getSingleton = originalGetSingleton;
    User.findOne = originalFindOne;
  }
});
