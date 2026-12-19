export interface Transfer {
  txid: string;
  kind: string;
  status: string;
  blockHeight: number | null;
  timeSec: number | null;
  valueZats: number;
  memos: string[];
  recipientAddress: string | null;
}

export interface Recipient {
  address: string;
  amountZats: number;
  memo?: string;
}

export interface Wallet {
  address(): Promise<string>;
  transfers(memoFilter?: string): Promise<Transfer[]>;
  send(recipients: Recipient[]): Promise<string[]>;
  height(): Promise<number>;
  viewingKey(): Promise<{ ufvk: string; birthday: number }>;
}

export const isConfirmed = (t: Transfer): boolean => t.status === 'confirmed' && t.blockHeight !== null;
