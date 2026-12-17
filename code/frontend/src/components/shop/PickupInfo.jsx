// Buyurtmani qayerdan olib ketish: ofis manzili va telefon (bosilsa qo'ng'iroq qilinadi)
import { STORE } from '../../utils/store';

export default function PickupInfo() {
  return (
    <div className="pickup">
      <b>Buyurtmani ofisimizdan olib ketasiz</b>
      <div>📍 {STORE.address}</div>
      <div>📞 <a href={STORE.phoneHref}>{STORE.phone}</a> <span className="dim">({STORE.phoneOwner})</span></div>
    </div>
  );
}
