export type JsonObject = Record<string, any>;

export type KvDocument = {
  id: string;
  ownerId: string;
  kind: string;
  revision: number;
  updatedAt: string;
  archived?: boolean;
  data: JsonObject;
};

export type KvImageReference = {
  $pic: string;
  $referenceImageId?: string;
};
