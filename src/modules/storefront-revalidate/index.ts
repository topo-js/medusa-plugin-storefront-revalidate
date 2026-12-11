import { Module } from "@medusajs/framework/utils";
import StorefrontRevalidateModuleService from "./service";

export const STOREFRONT_REVALIDATE_MODULE = "storefrontRevalidate";

export default Module(STOREFRONT_REVALIDATE_MODULE, {
  service: StorefrontRevalidateModuleService,
});

export * from "./types";
