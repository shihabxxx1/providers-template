import { ProviderContext, SettingsField } from "../types";

export const getSettingsSchema = async function ({
  providerContext,
}: {
  providerContext: ProviderContext;
}): Promise<SettingsField[]> {
  return [
    {
      key: "baseUrlOverride",
      type: "text",
      label: "Flicx Domain Override",
      description: "Use a Flicx domain or mirror instead of the default domain.",
      placeholder: "https://fli.cx",
      defaultValue: "",
    },
  ];
};
