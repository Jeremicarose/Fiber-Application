import { AppError } from '../database.js';
import { testnetConfig } from './fiber-testnet.js';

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
  id = 'fiber_testnet';
  capabilities() {
    const configured = !!testnetConfig();
    return {
      recordExternal: false,
      createRequest: false,
      execute: configured,
      trackNetworkStatus: configured,
      reason: configured
        ? 'Configured for verified CKB testnet SUSD test payments only. Requires approval, creates/verifies a real invoice, and records only independently verified node status. Not USD settlement.'
        : 'Fiber testnet execution is unavailable until verified sender/recipient nodes are configured on the server. Manual bank workflow remains available.',
    };
  }
  execute(): never {
    const configured = !!testnetConfig();
    throw new AppError(
      configured ? 409 : 503,
      configured
        ? 'Select an approved SUSD test-asset payment and use the Fiber testnet execution action.'
        : 'Fiber testnet execution is unavailable until verified sender/recipient nodes are configured on the server. Manual bank workflow remains available.',
    );
  }
}
export const providers: PaymentProvider[] = [
  new ManualPaymentProvider(),
  new FiberPaymentProvider(),
];
export function findProvider(id: string) {
  if (id === 'fiber') return providers.find((p) => p.id === 'fiber_testnet');
  return providers.find((p) => p.id === id);
}
