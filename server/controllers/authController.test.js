import assert from "node:assert/strict";
import test from "node:test";
import User from "../models/User.js";
import { register } from "./authController.js";

const request = {
  body: {
    name: "Test User",
    email: "taken@example.com",
    password: "password123",
    phone: "977981234567",
    role: "customer",
  },
};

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

const duplicateEmailMessage =
  "An account with this email already exists. Please log in or use a different email.";

test("registration explains when an email is already in use", async () => {
  const originalFindOne = User.findOne;
  User.findOne = async () => ({ _id: "existing-user" });

  try {
    const response = createResponse();
    await register(request, response);

    assert.equal(response.statusCode, 409);
    assert.equal(response.body.message, duplicateEmailMessage);
  } finally {
    User.findOne = originalFindOne;
  }
});

test("registration explains duplicate-email database conflicts", async () => {
  const originalFindOne = User.findOne;
  const originalCreate = User.create;
  User.findOne = async () => null;
  User.create = async () => {
    const error = new Error("Duplicate email");
    error.code = 11000;
    error.keyPattern = { email: 1 };
    throw error;
  };

  try {
    const response = createResponse();
    await register(request, response);

    assert.equal(response.statusCode, 409);
    assert.equal(response.body.message, duplicateEmailMessage);
  } finally {
    User.findOne = originalFindOne;
    User.create = originalCreate;
  }
});
