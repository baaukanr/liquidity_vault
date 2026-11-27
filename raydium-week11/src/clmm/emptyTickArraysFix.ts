
import { PoolUtils } from "@raydium-io/raydium-sdk-v2";

const OUR_POOL_ID =
  "A5ggkzE49XxD7m63bHEBMvby6wFB8AYp2FnEPv5St489";

let applied = false;

export function applyEmptyTickArraysFix(): void {
  if (applied) return;

  const original =
    PoolUtils.fetchMultiplePoolTickArrays.bind(PoolUtils);

  (PoolUtils as any).fetchMultiplePoolTickArrays =
    async (...args: any[]) => {
      const result = await (original as any)(...args);

      if (!result || typeof result !== "object") {
        throw new Error(
          "Unexpected tick array response from Raydium"
        );
      }

      if (result[OUR_POOL_ID] == null) {
        console.log(
          "New pool has no initialized tick arrays"
        );

        result[OUR_POOL_ID] = {};
      }

      return result;
    };

  applied = true;

  console.log(
    "Empty tick arrays compatibility fix enabled"
  );
}
