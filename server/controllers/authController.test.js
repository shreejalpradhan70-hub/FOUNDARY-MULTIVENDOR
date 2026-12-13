import assert from "node:assert/strict";
import test from "node:test";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { logout, register } from "./authController.js";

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
    clearCookie(name) {
      this.clearedCookie = name;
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

test("logout invalidates existing access tokens and clears the refresh token", async () => {
  const originalVerify = jwt.verify;
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  let update;
  jwt.verify = () => ({ id: "user-id" });
  User.findByIdAndUpdate = async (_id, changes) => {
    update = changes;
  };

  try {
    const response = createResponse();
    await logout({ cookies: { refreshToken: "valid-refresh-token" } }, response);

    assert.deepEqual(update, {
      $set: { refreshToken: null },
      $inc: { sessionVersion: 1 },
    });
    assert.equal(response.clearedCookie, "refreshToken");
    assert.deepEqual(response.body, { message: "Logged out successfully" });
  } finally {
    jwt.verify = originalVerify;
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  }
});
