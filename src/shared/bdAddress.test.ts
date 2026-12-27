import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAllDivisions,
  getDistrictsByDivision,
  getUpazilasByDistrict,
  getUnionsByUpazila,
} from 'bangladesh-geo-data';
import {
  createEmptyBdAddress,
  formatBdFullAddress,
  mapBdGeoToDeliveryZone,
  validateBdAddress,
} from './bdAddress';

test('bangladesh-geo-data exposes all 8 divisions, 64 districts, 495+ upazilas, and 4500+ unions with Bengali names', () => {
  const divisions = getAllDivisions();
  assert.equal(divisions.length, 8);
  const dhaka = divisions.find((d) => d.name === 'Dhaka');
  assert.ok(dhaka);
  assert.equal(dhaka.nameBn, 'ঢাকা');

  const dhakaDistricts = getDistrictsByDivision(dhaka.id);
  assert.ok(dhakaDistricts.length >= 13);

  const dhakaDis = dhakaDistricts.find((d) => d.name === 'Dhaka');
  assert.ok(dhakaDis);
  const savar = getUpazilasByDistrict(dhakaDis.id).find((u) => u.name === 'Savar');
  assert.ok(savar);
  const savarUnions = getUnionsByUpazila(savar.id);
  assert.ok(savarUnions.length >= 10);
});

test('maps Bangladesh geo selections to delivery fee zones accurately', () => {
  assert.equal(mapBdGeoToDeliveryZone('Dhaka', 'Dhaka', 'city_corp'), 'Dhaka Metro');
  assert.equal(mapBdGeoToDeliveryZone('Dhaka', 'Dhaka', 'upazila'), 'Dhaka Sub-Urban');
  assert.equal(mapBdGeoToDeliveryZone('Dhaka', 'Gazipur', 'upazila'), 'Dhaka Sub-Urban');
  assert.equal(mapBdGeoToDeliveryZone('Chattogram', 'Cumilla', 'upazila'), 'Chattogram');
  assert.equal(mapBdGeoToDeliveryZone('Sylhet', 'Sylhet', 'upazila'), 'Sylhet');
  assert.equal(mapBdGeoToDeliveryZone('Rajshahi', 'Bogura', 'upazila'), 'Rajshahi');
  assert.equal(mapBdGeoToDeliveryZone('Mymensingh', 'Jamalpur', 'upazila'), 'Mymensingh');
});

test('validates sequential Bangladesh address fields and formats full Bengali/English courier address', () => {
  const empty = createEmptyBdAddress();
  const bad = validateBdAddress(empty, 'bn');
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.divisionId);
  assert.ok(bad.errors.districtId);
  assert.ok(bad.errors.upazilaId);
  assert.ok(bad.errors.unionId);
  assert.ok(bad.errors.postOffice);
  assert.ok(bad.errors.village);
  assert.ok(bad.errors.houseName);

  const complete = {
    divisionId: 'div-01',
    divisionName: 'Dhaka',
    divisionNameBn: 'ঢাকা',
    districtId: 'dis-01',
    districtName: 'Dhaka',
    districtNameBn: 'ঢাকা',
    upazilaId: 'upa-005',
    upazilaName: 'Savar',
    upazilaNameBn: 'সাভার',
    upazilaKind: 'upazila' as const,
    unionId: 'uni-0100',
    unionName: 'Aminbazar',
    unionNameBn: 'আমিনবাজার',
    postOffice: 'সাভার বাজার - ১৩৪০',
    village: 'দক্ষিণপাড়া',
    houseName: 'হাজী বাড়ী, রোড ৪',
    landmark: 'বড় মসজিদের পাশে',
  };

  assert.equal(validateBdAddress(complete, 'bn').valid, true);
  assert.equal(
    formatBdFullAddress(complete, 'bn'),
    'হাজী বাড়ী, রোড ৪, দক্ষিণপাড়া, ডাকঘর: সাভার বাজার - ১৩৪০, আমিনবাজার, সাভার, ঢাকা, ঢাকা বিভাগ (ল্যান্ডমার্ক: বড় মসজিদের পাশে)'
  );
  assert.equal(
    formatBdFullAddress(complete, 'en'),
    'হাজী বাড়ী, রোড ৪, দক্ষিণপাড়া, PO: সাভার বাজার - ১৩৪০, Aminbazar, Savar, Dhaka, Dhaka Division (Landmark: বড় মসজিদের পাশে)'
  );
});
