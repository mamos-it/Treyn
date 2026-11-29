import test from "node:test";
import assert from "node:assert/strict";
import { placeName } from "./place-name";

test("capitalised station names become readable", () => {
  assert.equal(placeName("TORINO PORTA NUOVA"), "Torino Porta Nuova");
  assert.equal(placeName("REGGIO EMILIA AV"), "Reggio Emilia AV");
  assert.equal(placeName("VENEZIA S.LUCIA"), "Venezia S.Lucia");
  assert.equal(placeName("BORGO SAN DALMAZZO DI CUNEO"), "Borgo San Dalmazzo di Cuneo");
  assert.equal(placeName("Bologna C.le"), "Bologna C.le");
  assert.equal(placeName("Milano Centrale (Milan)"), "Milano Centrale");
  assert.equal(placeName("Venezia S.Lucia (Venice)"), "Venezia S.Lucia");
});
