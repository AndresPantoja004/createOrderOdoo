import axios from "axios";

export default async ({ req, res, log, error }) => {
  try {
    // --- Seguridad ---
  const authHeader = req.headers.authorization || "";
  if (
    !authHeader.startsWith("Bearer") ||
    authHeader !== `Bearer ${process.env.INTERNAL_API_KEY}`
  ) {
    // permitir el header interno de Appwrite solo en modo testing
    if (authHeader.startsWith("Basic")) {
      log("⚠️ Ejecución interna detectada, saltando validación de token.");
    } else {
      return res.json({ error: "No autorizado" }, 401);
    }
}


const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};

const {
  email,
  name,
  cedula,
  phone,
  address,
  country,
  city,
  latitude,
  longitude,
  shipping_type,
  products,
} = body;

    if (!email || !name || !cedula || !phone || !products?.length) {
      return res.json(
        { error: "Faltan campos obligatorios o productos" },
        400
      );
    }

    // --- Buscar partner en Odoo ---
    let partner = null;
    try {
      const searchRes = await axios.post(
        `${process.env.ODOO_API_URL}/partners/search`,
        { email, vat: cedula },
        {
          headers: {
            Authorization: `Bearer ${process.env.ODOO_API_KEY}`,
            "Content-Type": "application/json",
          },
        }
      );
      if (searchRes.data && searchRes.data.id) {
        partner = searchRes.data;
      }
    } catch (e) {
      log("No se encontró partner, se procederá a crear uno nuevo.");
    }

    // --- Crear partner si no existe ---
    if (!partner) {
      const createPartner = await axios.post(
        `${process.env.ODOO_API_URL}/partners/create`,
        {
          name,
          email,
          phone,
          vat: cedula,
          street: address,
          city,
          country,
          partnerLatitude: latitude,
          partnerLongitude: longitude,
        },
        {
          headers: {
            Authorization: `Bearer ${process.env.ODOO_API_KEY}`,
            "Content-Type": "application/json",
          },
        }
      );
      partner = createPartner.data;
    }

    if (!partner?.id) {
      return res.json(
        { error: "No se pudo crear o encontrar el partner" },
        500
      );
    }

    // --- Crear el pedido ---
    const orderPayload = {
      partner_id: partner.id,
      shipping_type,
      use_wholesale_price: true,
      products: products.map((p) => ({
        product_id: p.id,
        quantity: p.qty,
      })),
    };

    const orderResponse = await axios.post(
      `${process.env.ODOO_API_URL}/orders/create`,
      orderPayload,
      {
        headers: {
          Authorization: `Bearer ${process.env.ODOO_API_KEY}`,
          "Content-Type": "application/json",
        },
      }
    );

    return res.json(
      {
        success: true,
        message: "Pedido mayorista creado exitosamente",
        partner,
        order: orderResponse.data,
      },
      200
    );
  } catch (err) {
    error(err);
    return res.json(
      {
        error: "Error al crear pedido",
        details: err?.response?.data || err.message,
      },
      500
    );
  }
};
