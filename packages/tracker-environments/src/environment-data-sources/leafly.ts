import logger from "@mediajel/tracker-core/logger";
import observable from "@mediajel/tracker-core/utils/create-events-observable";

import { pollForElement } from "@mediajel/tracker-core/sources/utils/poll-for-element";
import { queryText } from "@mediajel/tracker-core/utils/safe-dom";

const leaflyDataSource = () => {
  //TODO: Research on identifying per advertiser on leafly
  try {
    const isTrackerLoaded = (callback) => {
      const intervalId = setInterval(() => {
        if (typeof window.tracker === "function") {
          callback();
          clearInterval(intervalId);
        }
      }, 100);
    };

    const elements = ["div.jsx-1636262898.content.open p.font-bold.mt-md", ".price .font-bold.text-md"];

    pollForElement(elements, () => {
      if (window.location.href.includes("/order-status")) {
        const orderNumber = queryText("div.jsx-1636262898.content.open p.font-bold.mt-md").match(/#(\d+)/)?.[1];
        // No order number in the text: not an order this page can identify, so nothing is sent. The
        // lookup used to throw here; a fallback id would file every such order under the same one.
        if (!orderNumber) return;
        var total = queryText(".price .font-bold.text-md").replace("$", "");

        isTrackerLoaded(() => {
          observable.notify({
            transactionEvent: {
              id: orderNumber,
              total: parseFloat(total) || 0,
              tax: 0,
              shipping: 0,
              city: "N/A",
              state: "N/A",
              country: "N/A",
              currency: "USD",
              items: [],
            },
          });
        });
      }
    });
  } catch (error) {
    logger.info("trackError", JSON.stringify(error), "LEAFLY");
  }
};

export default leaflyDataSource;
