import { initialWorkspace } from "@/data/seeds";
import type { Customer, Workspace } from "./types";

export function companyCustomers(data: Workspace) {
  return data.customers.filter(
    (customer) => customer.sellerId === data.sellerId,
  );
}

// Keep the selected customer inside the active library, including after deletion.
export function selectCompanyCustomer(data: Workspace): Workspace {
  const customers = companyCustomers(data);
  if (customers.some((c) => c.id === data.customerId)) return data;
  return { ...data, customerId: customers[0]?.id ?? "" };
}

export function migrateWorkspace(data: Workspace): Workspace {
  const sellers = new Set(data.sellers.map((seller) => seller.id));
  const sellerId = sellers.has(data.sellerId)
    ? data.sellerId
    : data.sellers[0].id;
  const customers = data.customers.map((customer) => {
    const legacyLabel = customer.messages.some(
      (m) => m.role === "assistant" && m.intent === "口喷归档",
    );
    if (sellers.has(customer.sellerId) && !legacyLabel) return customer;
    // Legacy records have no provenance. Seed IDs survive renames.
    const seed = initialWorkspace.customers.find((c) => c.id === customer.id);
    return {
      ...customer,
      sellerId: sellers.has(customer.sellerId)
        ? customer.sellerId
        : seed && sellers.has(seed.sellerId)
          ? seed.sellerId
          : sellerId,
      messages: legacyLabel
        ? customer.messages.map((m) =>
            m.role === "assistant" && m.intent === "口喷归档"
              ? { ...m, intent: "复盘归档" }
              : m,
          )
        : customer.messages,
    };
  });
  return selectCompanyCustomer({ ...data, sellerId, customers });
}

export function nameTaken(
  data: Workspace,
  name: string,
  exceptId?: Customer["id"],
) {
  return data.customers.some(
    (c) => c.sellerId === data.sellerId && c.id !== exceptId && c.name === name,
  );
}
