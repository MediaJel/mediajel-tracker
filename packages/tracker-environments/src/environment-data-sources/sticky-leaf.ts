import observable from "@mediajel/tracker-core/utils/create-events-observable";

import { EnvironmentEvents } from "@mediajel/tracker-core/types";

const stickyLeafDataSource = () => {
  if (!window.location.pathname.includes("checkout")) {
    return;
  }
  try {
    const form = window["$sl"]?.cartReview?.form;
    const total = document.getElementById("total");
    // No review form or no total: there is no order on this page to read, so nothing is sent. These
    // lookups used to throw into the catch below; made null-safe, they sent a transaction called
    // "undefined - <date>" with a NaN total instead.
    if (!form || !total) return;

    observable.notify({
      transactionEvent: {
        id: `${form.name} - ${new Date()}`,
        total: parseFloat(total.innerText.replace(/^\D+/g, "")),
        tax: 0,
        shipping: 0,
        city: "N/A",
        state: "N/A",
        country: "USA",
        currency: "USD",
        items: [],
      },
    });
  } catch (error) {
    // window.tracker("trackError", JSON.stringify(error), "STICKYLEAF");
  }
};

export default stickyLeafDataSource;
