import type { Customer, CustomerMessage, PrescriptionData } from "@/lib/types";

/** Fixed portal token for the demo patient so the demo link is stable: /c/demo-patient-priya */
export const DEMO_PATIENT_TOKEN = "demo-patient-priya";

/** Demo patients for the SmileCare demo workspace. Fictional people and data. */
export function demoCustomers(workspaceId: string): { customers: Customer[]; messages: CustomerMessage[] } {
  const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  const base = { workspaceId, phone: "", email: "", consentNote: "Consent recorded at the front desk (demo)", lastSeenAt: null };
  const customers: Customer[] = [
    {
      ...base,
      id: "cust_demo_priya",
      name: "Priya Sharma",
      phone: "+91 90000 00001",
      notes: "Mild gum inflammation (gingivitis). Sensitive to cold. Prefers Hindi or English.",
      tags: ["gum-care"],
      consentAt: day(6),
      accessToken: DEMO_PATIENT_TOKEN,
      createdAt: day(6),
      updatedAt: day(1),
    },
    {
      ...base,
      id: "cust_demo_arjun",
      name: "Arjun Verma",
      email: "arjun@example.com",
      notes: "Clear aligners, month 3 of 14. Drinks a lot of tea.",
      tags: ["aligners"],
      consentAt: day(20),
      accessToken: "demo-patient-arjun",
      createdAt: day(20),
      updatedAt: day(3),
    },
  ];
  const rx: PrescriptionData = {
    doctorName: "Dr. Meera Iyer (BDS, MDS)",
    registrationNumber: "UPDC-A-12345 (demo)",
    diagnosis: "Generalised gingivitis",
    items: [
      {
        medicine: "Chlorhexidine 0.12% mouthwash",
        dose: "10 ml",
        frequency: "Twice daily after brushing",
        duration: "14 days",
        instructions: "Rinse for 30 seconds, do not swallow, no food for 30 minutes",
      },
      {
        medicine: "Soft-bristle toothbrush + interdental brush (size 2)",
        dose: "-",
        frequency: "Morning and night",
        duration: "Ongoing",
        instructions: "Gentle circular strokes along the gum line",
      },
    ],
    advice: "Bleeding should reduce within a week. Avoid very hot or cold drinks for a few days.",
    followUp: "Review in 2 weeks",
  };
  const messages: CustomerMessage[] = [
    {
      id: "cmsg_demo_1",
      workspaceId,
      customerId: "cust_demo_priya",
      kind: "prescription",
      sender: "business",
      title: "Your prescription — gum care",
      body: "Here is the plan we discussed today. Message us here if anything is unclear.",
      data: rx as unknown as Record<string, unknown>,
      createdById: null,
      readAt: day(5),
      createdAt: day(6),
    },
    {
      id: "cmsg_demo_2",
      workspaceId,
      customerId: "cust_demo_priya",
      kind: "tip",
      sender: "business",
      title: "A gum-friendly breakfast",
      body: "Start the day with something that needs chewing and is low in sugar: a guava or apple, a handful of soaked almonds, or vegetable poha with peanuts. Vitamin C (amla, guava, oranges) supports healing gums. Skip sugary biscuits with your morning chai, and rinse with water after tea.",
      data: {},
      createdById: null,
      readAt: null,
      createdAt: day(1),
    },
    {
      id: "cmsg_demo_3",
      workspaceId,
      customerId: "cust_demo_arjun",
      kind: "reminder",
      sender: "business",
      title: "Switch to aligner set 7",
      body: "Time to move to set 7 this Sunday. Wear them 22 hours a day and remove them for tea.",
      data: {},
      createdById: null,
      readAt: null,
      createdAt: day(3),
    },
  ];
  return { customers, messages };
}
