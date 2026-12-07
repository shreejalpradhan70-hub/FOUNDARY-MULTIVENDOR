import { sendEmail } from "../utils/sendEmail.js";
import Settings from "../models/Settings.js";

// @desc    Submit contact form message
// @route   POST /api/contact
// @access  Public
export const submitContactForm = async (req, res, next) => {
  try {
    const { name, email, subject, message } = req.body;

    if (!name || !email || !subject || !message) {
      return res.status(400).json({ message: "All fields are required" });
    }
    if (
      String(name).length > 100 ||
      String(email).length > 254 ||
      String(subject).length > 160 ||
      String(message).length > 5000
    ) {
      return res.status(400).json({ message: "Contact message is too long" });
    }

    // Email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ message: "Please provide a valid email address" });
    }

    const settings = await Settings.getSingleton();
    const adminEmail = settings.supportEmail || process.env.EMAIL_USER;

    if (!adminEmail || !process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
      return res.status(503).json({
        message: "Contact messages are temporarily unavailable. Please try again later.",
      });
    }

    const escapeHtml = (value) =>
      String(value).replace(/[&<>"']/g, (character) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character]);

    await sendEmail({
      to: adminEmail,
      subject: `[Contact Form] ${String(subject).slice(0, 160)}`,
      html: `
          <div style="font-family: sans-serif; padding: 20px;">
            <h2>New Contact Inquiry</h2>
            <p><strong>From:</strong> ${escapeHtml(name)} (&lt;${escapeHtml(email)}&gt;)</p>
            <p><strong>Subject:</strong> ${escapeHtml(subject)}</p>
            <hr />
            <p><strong>Message:</strong></p>
            <p style="white-space: pre-wrap; background: #f4f4f5; padding: 15px; border-radius: 8px;">${escapeHtml(message)}</p>
          </div>
        `,
    });

    res.status(200).json({
      success: true,
      message: "Thank you for reaching out. Your message has been sent successfully!",
    });
  } catch (error) {
    next(error);
  }
};
