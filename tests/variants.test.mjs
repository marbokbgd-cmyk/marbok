import test from "node:test";
import assert from "node:assert/strict";
import {catalog, findProducts, combine, picking} from "../utils/portal.mjs";
import {resolveVariant} from "../utils/variant.mjs";
import {insights} from "../utils/insights.mjs";
import {summarize} from "../server/storeReview.mjs";
const a={_id:"a",name:"Jagoda",productKey:"123",price:"10",image:"one"};
const b={_id:"b",name:"Limun",productKey:"123",price:"15",image:"two"};
const info=[{key:"id:a",place:"A",barcode:"001",stock:4,cost:6},{key:"id:b",place:"B",barcode:"002",stock:5,cost:8}];
const products=catalog([{categoryProducts:[{contentArea:[a,b,a]}]}],info);
const lines=[a,b].map(({_id,name,productKey,price},i)=>({productId:_id,name,productKey,price,quantity:i+1}));
test("One SKU shows both flavors once, preserving images, stock and barcodes",()=>{
 assert.deepEqual(findProducts(products,"123").map(p=>[p.name,p.image,p.stock]),[["Jagoda","one",4],["Limun","two",5]]);
 assert.deepEqual(findProducts(products,"002").map(p=>p.name),["Limun"]);
});
test("Add quantities only within the chosen flavor",()=>{
 assert.deepEqual(combine(lines,[lines[0]]).map(p=>[p.productId,p.quantity]),[["a",2],["b",2]]);
});
test("Historical orders require an exact unambiguous match",()=>{
 assert.equal(resolveVariant(products,{name:"Limun",productKey:"123"})._id,"b");
 assert.equal(resolveVariant(products,{name:"Trešnja",productKey:"123"}),undefined);
 assert.equal(resolveVariant(products,{...lines[0],productId:"missing"}),undefined);
 assert.equal(resolveVariant([a,{...a,_id:"c"}],{name:a.name,productKey:"123"}),undefined);
});
test("Picking, store review and margin split a shared SKU",()=>{
 const now=new Date("2026-12-17T09:00:00Z");
 const o={storeId:"s",items:lines,createdAt:now.toISOString(),totalPrice:"40 rsd"};
 assert.deepEqual(picking(lines,info,150).lines.map(x=>[x.name,x.place]),[["Jagoda","A"],["Limun","B"]]);
 assert.equal(summarize([o],{_id:"s"},now).distinct,2);
 assert.deepEqual(insights([o],products,info,"Dan",now).ranking.map(x=>[x.name,x.profit]),[["Limun",14],["Jagoda",4]]);
});
