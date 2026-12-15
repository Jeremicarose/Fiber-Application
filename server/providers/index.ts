import { AppError } from '../database.js';
export interface PaymentProvider {
  id: string;
  capabilities(): {
    recordExternal: boolean;
    createRequest: boolean;
    execute: boolean;
    trackNetworkStatus: boolean;
    reason: string;
  };
  execute(): never;
}
export class ManualPaymentProvider implements PaymentProvider {
  id = 'manual';
  capabilities() {
    return {
      recordExternal: true,
      createRequest: false,
      execute: false,
      trackNetworkStatus: false,
      reason:
        'Record payments made through your bank or provider. No funds are sent by this application.',
    };
  }
  execute(): never {
    throw new AppError(
      409,
      'Make the payment with your bank or provider, then record its reference and initiation time here.',
    );
  }
}
export class FiberPaymentProvider implements PaymentProvider {
  id = 'fiber';
  capabilities() {
    return {
      recordExternal: false,
      createRequest: false,
      execute: false,
      trackNetworkStatus: false,
      reason:
        'Unavailable: no installed and verified Fiber SDK, testnet node, asset configuration or funded channel. No Fiber transaction has been executed.',
    };
  }
  execute(): never {
    throw new AppError(503, this.capabilities().reason);
  }
}
export const providers: PaymentProvider[] = [
  new ManualPaymentProvider(),
  new FiberPaymentProvider(),
];
