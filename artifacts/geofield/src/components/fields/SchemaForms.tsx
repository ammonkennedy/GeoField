import { DateTime24Input } from "../DateTime24Input";
import { OrderedFields, type FieldOrderProps } from "./OrderedFields";
import { Input } from "../ui/input";
import { Label } from "../ui/label";

const DECIMAL_PRECISION_MESSAGE = "Use no more than 7 digits after the decimal point.";

function parameterPrecisionError(value: unknown): string {
  const text = String(value ?? "").trim();
  if (!text) return "";
  // Text qualifiers are valid parameter values. For values that are entirely
  // numeric (including scientific notation), constrain the mantissa only.
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) return "";
  const mantissa = text.split(/[eE]/)[0];
  const decimals = mantissa.split(".")[1]?.length ?? 0;
  return decimals > 7 ? DECIMAL_PRECISION_MESSAGE : "";
}

function ParameterInput({ register, name, placeholder }: { register: any; name: string; placeholder?: string }) {
  const registration = register(name, {
    validate: (value: unknown) => parameterPrecisionError(value) || true,
  });
  return (
    <Input
      type="text"
      inputMode="text"
      placeholder={placeholder}
      {...registration}
      onInput={(event) => {
        event.currentTarget.setCustomValidity(parameterPrecisionError(event.currentTarget.value));
      }}
    />
  );
}

export const BaseFields = ({ register, errors, collectionDate, onCollectionDateChange, order, onOrderChange, extraFields, locationAction }: any) => (
  <OrderedFields extraFields={extraFields} order={order} onOrderChange={onOrderChange} className="grid grid-cols-1 md:grid-cols-2 gap-6">
    <div key="sampleId" className="space-y-2">
      <Label htmlFor="sampleId">Sample ID / Label</Label>
      <Input id="sampleId" placeholder="e.g. W-24-001" {...register("sampleId")} />
      {errors.sampleId && <span className="text-xs text-destructive">{errors.sampleId.message}</span>}
    </div>
    <div key="collectionDate" className="space-y-2">
      <Label htmlFor="collectionDate">Collection Date &amp; Time</Label>
      <DateTime24Input id="collectionDate" value={collectionDate} onChange={onCollectionDateChange} />
    </div>
    <div key="location" className="space-y-2 md:col-span-2">
      <div className="flex items-center justify-between gap-2"><Label htmlFor="location">Location / GPS</Label>{locationAction}</div>
      <Input id="location" placeholder="Lat, Long or description" {...register("fields.location")} />
    </div>
  </OrderedFields>
);

export const WaterFields = ({ register, order, onOrderChange, extraFields, hiddenParameters, onRemoveParameter }: any) => (
  <OrderedFields extraFields={extraFields} order={order} onOrderChange={onOrderChange} hiddenParameters={hiddenParameters} onRemoveParameter={onRemoveParameter} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
    <div key="waterSource" className="space-y-2">
      <Label htmlFor="waterSource">Water Source</Label>
      <select id="waterSource" className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm" {...register("fields.waterSource")}>
        <option value="">Select water source...</option>
        <option value="Groundwater">Groundwater</option>
        {/* Preserve legacy saved values without offering the broad category for new samples. */}
        <option value="Surface water" hidden>Surface water</option>
        {["Snow", "Ice", "Stream", "Spring", "River", "Lake", "Pond", "Reservoir", "Wetland", "Ocean / Seawater", "Other"].map(source => (
          <option key={source} value={source}>{source}</option>
        ))}
      </select>
    </div>
    <div key="temperature" className="space-y-2"><Label>Water Temp (°C)</Label><ParameterInput register={register} name="fields.temperature" /></div>
    <div key="ph" className="space-y-2"><Label>pH Level</Label><ParameterInput register={register} name="fields.ph" /></div>
    <div key="do" className="space-y-2"><Label>Dissolved Oxygen (mg/L)</Label><ParameterInput register={register} name="fields.do" /></div>
    <div key="conductivity" className="space-y-2"><Label>Conductivity (μS/cm)</Label><ParameterInput register={register} name="fields.conductivity" /></div>
    <div key="turbidity" className="space-y-2"><Label>Turbidity (FNU)</Label><ParameterInput register={register} name="fields.turbidity" /></div>
    <div key="color" className="space-y-2"><Label>Water Color</Label><Input {...register("fields.color")} placeholder="e.g. Clear, murky brown" /></div>
  </OrderedFields>
);

export const AirFields = ({ register, order, onOrderChange, extraFields, hiddenParameters, onRemoveParameter }: any) => (
  <OrderedFields extraFields={extraFields} order={order} onOrderChange={onOrderChange} hiddenParameters={hiddenParameters} onRemoveParameter={onRemoveParameter} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
    <div key="pidReading" className="space-y-2"><Label>PID Reading</Label><ParameterInput register={register} name="fields.pidReading" placeholder="e.g. 2.450 or ND" /></div>
    <div key="pidUnits" className="space-y-2">
      <Label>PID Units</Label>
      <select className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm" {...register("fields.pidUnits")}>
        <option value="">Select units...</option>
        <option value="ppm">ppm</option>
        <option value="ppb">ppb</option>
        <option value="mg/m3">mg/m3</option>
        <option value="ug/m3">ug/m3</option>
      </select>
    </div>
    <div key="targetCompound" className="space-y-2"><Label>Target Compound / VOC</Label><Input {...register("fields.targetCompound")} placeholder="e.g. Benzene, total VOCs" /></div>
    <div key="lampEnergy" className="space-y-2">
      <Label>Lamp Energy</Label>
      <select className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm" {...register("fields.lampEnergy")}>
        <option value="">Select lamp...</option>
        <option value="9.8 eV">9.8 eV</option>
        <option value="10.6 eV">10.6 eV</option>
        <option value="11.7 eV">11.7 eV</option>
      </select>
    </div>
    <div key="calibrationGas" className="space-y-2"><Label>Calibration Gas</Label><Input {...register("fields.calibrationGas")} placeholder="e.g. Isobutylene" /></div>
    <div key="alarmStatus" className="space-y-2">
      <Label>Alarm Status</Label>
      <select className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm" {...register("fields.alarmStatus")}>
        <option value="">Select status...</option>
        <option value="No Alarm">No Alarm</option>
        <option value="Low Alarm">Low Alarm</option>
        <option value="High Alarm">High Alarm</option>
        <option value="STEL Alarm">STEL Alarm</option>
        <option value="TWA Alarm">TWA Alarm</option>
      </select>
    </div>
    <div key="samplingMode" className="space-y-2">
      <Label>Sampling Mode</Label>
      <select className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm" {...register("fields.samplingMode")}>
        <option value="">Select mode...</option>
        <option value="Grab">Grab</option>
        <option value="Continuous">Continuous</option>
        <option value="Headspace">Headspace</option>
        <option value="Breathing Zone">Breathing Zone</option>
      </select>
    </div>
    <div key="ambientTemperature" className="space-y-2"><Label>Ambient Temp (°C)</Label><ParameterInput register={register} name="fields.ambientTemperature" /></div>
    <div key="relativeHumidity" className="space-y-2"><Label>Relative Humidity (%)</Label><ParameterInput register={register} name="fields.relativeHumidity" /></div>
    <div key="odor" className="space-y-2"><Label>Odor</Label><Input {...register("fields.odor")} placeholder="e.g. None, solvent, petroleum" /></div>
  </OrderedFields>
);

export const RockFields = ({ register, order, onOrderChange, extraFields, hiddenParameters, onRemoveParameter }: { register: any } & FieldOrderProps) => (
  <OrderedFields extraFields={extraFields} order={order} onOrderChange={onOrderChange} hiddenParameters={hiddenParameters} onRemoveParameter={onRemoveParameter} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
    <div key="rockType" className="space-y-2">
      <Label>Rock Type</Label>
      <select className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm" {...register("fields.rockType")}>
        <option value="">Select type...</option>
        <option value="Igneous">Igneous</option>
        <option value="Sedimentary">Sedimentary</option>
        <option value="Metamorphic">Metamorphic</option>
      </select>
    </div>
    <div key="rockName" className="space-y-2"><Label>Rock Name</Label><Input {...register("fields.rockName")} placeholder="e.g. Basalt, Sandstone" /></div>
    <div key="lithology" className="space-y-2">
      <Label>Lithology</Label>
      <select className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm" {...register("fields.lithology")}>
        <option value="">Select lithology...</option>
        <optgroup label="Clastic Sedimentary">
          <option value="Conglomerate">Conglomerate</option>
          <option value="Breccia">Breccia</option>
          <option value="Sandstone">Sandstone</option>
          <option value="Siltstone">Siltstone</option>
          <option value="Shale">Shale</option>
          <option value="Mudstone">Mudstone</option>
        </optgroup>
        <optgroup label="Chemical/Organic Sedimentary">
          <option value="Limestone">Limestone</option>
          <option value="Dolostone">Dolostone</option>
          <option value="Chert">Chert</option>
          <option value="Coal">Coal</option>
          <option value="Evaporite">Evaporite</option>
        </optgroup>
        <optgroup label="Igneous">
          <option value="Granite">Granite</option>
          <option value="Diorite">Diorite</option>
          <option value="Gabbro">Gabbro</option>
          <option value="Basalt">Basalt</option>
          <option value="Andesite">Andesite</option>
          <option value="Rhyolite">Rhyolite</option>
          <option value="Obsidian">Obsidian</option>
          <option value="Pumice">Pumice</option>
          <option value="Tuff">Tuff</option>
        </optgroup>
        <optgroup label="Metamorphic">
          <option value="Quartzite">Quartzite</option>
          <option value="Marble">Marble</option>
          <option value="Slate">Slate</option>
          <option value="Phyllite">Phyllite</option>
          <option value="Schist">Schist</option>
          <option value="Gneiss">Gneiss</option>
          <option value="Hornfels">Hornfels</option>
          <option value="Amphibolite">Amphibolite</option>
        </optgroup>
      </select>
    </div>
    <div key="color" className="space-y-2"><Label>Color</Label><Input {...register("fields.color")} /></div>
    <div key="texture" className="space-y-2"><Label>Texture</Label><Input {...register("fields.texture")} placeholder="e.g. Fine, Porphyritic" /></div>
    <div key="sorting" className="space-y-2">
      <Label>Sorting</Label>
      <select className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm" {...register("fields.sorting")}>
        <option value="">Select sorting...</option>
        <option value="Very Well Sorted">Very Well Sorted</option>
        <option value="Well Sorted">Well Sorted</option>
        <option value="Moderately Sorted">Moderately Sorted</option>
        <option value="Poorly Sorted">Poorly Sorted</option>
        <option value="Very Poorly Sorted">Very Poorly Sorted</option>
        <option value="N/A">N/A (non-clastic)</option>
      </select>
    </div>
    <div key="hardness" className="space-y-2"><Label>Hardness (Mohs)</Label><ParameterInput register={register} name="fields.hardness" /></div>
    <div key="specificGravity" className="space-y-2"><Label>Specific Gravity</Label><ParameterInput register={register} name="fields.specificGravity" /></div>
    <div key="magnetism" className="space-y-2"><Label>Magnetism</Label><Input {...register("fields.magnetism")} /></div>
    <div key="weight" className="space-y-2"><Label>Weight (g)</Label><ParameterInput register={register} name="fields.weight" /></div>
  </OrderedFields>
);

export const SoilFields = ({ register, order, onOrderChange, extraFields, hiddenParameters, onRemoveParameter }: any) => (
  <OrderedFields extraFields={extraFields} order={order} onOrderChange={onOrderChange} hiddenParameters={hiddenParameters} onRemoveParameter={onRemoveParameter} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
    <div key="texture" className="space-y-2"><Label>Soil Texture</Label>
      <select className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm" {...register("fields.texture")}>
        <option value="">Select texture...</option>
        <option value="Sand">Sand</option>
        <option value="Silt">Silt</option>
        <option value="Clay">Clay</option>
        <option value="Loam">Loam</option>
      </select>
    </div>
    <div key="color" className="space-y-2"><Label>Color (Munsell)</Label><Input {...register("fields.color")} placeholder="e.g. 10YR 4/6" /></div>
    <div key="horizon" className="space-y-2"><Label>Horizon</Label><Input {...register("fields.horizon")} placeholder="e.g. O, A, B, C" /></div>
    <div key="moisture" className="space-y-2"><Label>Moisture Content</Label>
      <select className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm" {...register("fields.moisture")}>
        <option value="">Select...</option>
        <option value="Dry">Dry</option>
        <option value="Moist">Moist</option>
        <option value="Wet">Wet</option>
      </select>
    </div>
    <div key="ph" className="space-y-2"><Label>pH Level</Label><ParameterInput register={register} name="fields.ph" /></div>
    <div key="depth" className="space-y-2"><Label>Depth (cm)</Label><ParameterInput register={register} name="fields.depth" /></div>
    <div key="structure" className="space-y-2"><Label>Structure</Label><Input {...register("fields.structure")} placeholder="e.g. Granular, Blocky" /></div>
    <div key="organicMatter" className="space-y-2"><Label>Organic Matter (%)</Label><ParameterInput register={register} name="fields.organicMatter" /></div>
    <div key="ec" className="space-y-2"><Label>Electrical Conductivity (mS/cm)</Label><ParameterInput register={register} name="fields.ec" /></div>
    <div key="weight" className="space-y-2"><Label>Weight (g)</Label><ParameterInput register={register} name="fields.weight" /></div>
  </OrderedFields>
);
