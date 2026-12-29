import { Inject, Injectable } from "@nestjs/common";
import { validateSlots } from "src/shared/domain/schedule";
import { isValidTimeZone } from "src/shared/domain/time-zone";
import { invalidTimeZone } from "src/shared/domain/time-zone.errors";
import { Tenant } from "src/tenants/domain/tenant.entity";
import { withSelfOrderUrl } from "../domain/store-url";
import { emptyUpdate, storeNotFound } from "../domain/store.errors";
import { STORE_REPOSITORY, type IStoreRepository, type StorePatch } from "../domain/store.repository";

@Injectable()
export class UpdateStoreUseCase {

    constructor(
        @Inject(STORE_REPOSITORY)
        private readonly storeRepository: IStoreRepository,
    ){}

    async execute(tenant: Tenant, storeId: string, input: StorePatch){
        const patch: StorePatch = {};
        if (input.name !== undefined) patch.name = input.name.trim();
        if (input.address !== undefined) patch.address = input.address;
        if (input.phone !== undefined) patch.phone = input.phone;
        if (input.whatsapp_number !== undefined) patch.whatsapp_number = input.whatsapp_number;
        if (input.timezone !== undefined) {
            // Zona IANA invalida: 400 antes de tocar la base.
            if (!isValidTimeZone(input.timezone)) throw invalidTimeZone();
            patch.timezone = input.timezone;
        }
        if (input.dine_in_enabled !== undefined) patch.dine_in_enabled = input.dine_in_enabled;
        if (input.pickup_enabled !== undefined) patch.pickup_enabled = input.pickup_enabled;
        if (input.delivery_enabled !== undefined) patch.delivery_enabled = input.delivery_enabled;
        if (input.shipping_amount !== undefined) patch.shipping_amount = input.shipping_amount;
        if (input.opening_hours !== undefined) {
            validateSlots(input.opening_hours);
            patch.opening_hours = input.opening_hours;
        }
        if (Object.keys(patch).length === 0) throw emptyUpdate();

        const store = await this.storeRepository.update(tenant.tenant_id, storeId, patch);
        if (!store) throw storeNotFound();

        return withSelfOrderUrl(tenant.slug, store);
    }
}
