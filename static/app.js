/* Unified Billing System — consolidated JS. Original page code is in isolated sections. */
"use strict";
const UBS_PAGE=document.documentElement.dataset.page;
const UBS_DATA=JSON.parse(document.getElementById("ubs-data")?.textContent || "{}");
const CSRF=document.querySelector('meta[name="csrf-token"]')?.content || "";
function ubsFetch(url,options={}){
  const headers=new Headers(options.headers||{});
  headers.set("X-CSRF-Token",CSRF);
  return fetch(url,{...options,headers,credentials:"same-origin"});
}
async function ubsRequest(url,method="GET",data){
  const options={method};
  if(data!==undefined){options.headers={"Content-Type":"application/json"}; options.body=JSON.stringify(data);}
  const response=await ubsFetch(url,options);
  const r=await response.json().catch(()=>({message:"Server returned HTTP "+response.status}));
  if(!response.ok)throw new Error(r.message||"Request failed.");
  return r;
}
// Print one clean invoice document using current or persisted invoice data.
function ubsPrintInvoice(invoice) {
    const element=(tag,text,className)=>{
        const node=document.createElement(tag);
        if(text!==undefined)node.textContent=String(text);
        if(className)node.className=className;
        return node;
    };
    const money=value=>"₹"+Number(value).toLocaleString("en-IN",{
        minimumFractionDigits:2,maximumFractionDigits:2
    });
    const formatDate=value=>{
        if(!value)return "";
        const parts=String(value).split("-");
        return parts.length===3?parts.reverse().join("-"):String(value);
    };
    document.querySelector(".ubs-print-invoice")?.remove();
    const sheet=element("article",undefined,"ubs-print-invoice");
    const heading=element("div",undefined,"print-heading");
    heading.append(element("div","UNIFIED BILLING SYSTEM","print-brand"));
    const title=element("div");
    title.append(element("div",invoice.draft?"INVOICE SUMMARY":"INVOICE","print-title"),
                 element("p","Invoice No: "+invoice.invoiceNumber,"print-meta"));
    if(invoice.draft)title.append(element("p","Draft calculation","print-meta"));
    heading.append(title);
    sheet.append(heading);

    const info=element("div",undefined,"print-info");
    const billTo=element("div");
    billTo.append(element("p","Bill to","print-label"),
                  element("p",invoice.customerName,"print-customer"),
                  element("p","Customer ID: "+invoice.customerId));
    const issue=element("div");
    issue.append(element("p","Invoice details","print-label"),
                 element("p","Invoice date: "+formatDate(invoice.invoiceDate)));
    if(invoice.startDate && invoice.endDate){
        issue.append(element("p","Billing period: "+formatDate(invoice.startDate)+" to "+formatDate(invoice.endDate)));
    }
    info.append(billTo,issue);
    sheet.append(info);

    const table=element("table");
    const thead=element("thead");
    const headRow=element("tr");
    ["No.","Product / item","Qty","Unit price","Amount"].forEach(v=>headRow.append(element("th",v)));
    thead.append(headRow);
    const tbody=element("tbody");
    invoice.items.forEach((item,index)=>{
        const row=element("tr");
        [index+1,item.itemName,item.quantity,money(item.price),money(item.amount)].forEach(v=>row.append(element("td",v)));
        tbody.append(row);
    });
    table.append(thead,tbody);
    sheet.append(table);

    const totals=element("div",undefined,"print-totals");
    function addTotal(label,amount,grand=false){
        const row=element("div",undefined,"print-total-row"+(grand?" print-grand":""));
        row.append(element("span",label),element("strong",money(amount)));
        totals.append(row);
    }
    if(invoice.summary){
        addTotal("Subtotal",invoice.summary.subtotal);
        addTotal("Discount ("+invoice.summary.discountPercent+"%)",invoice.summary.discount);
        addTotal("GST ("+invoice.summary.gstPercent+"%)",invoice.summary.gst);
    }
    addTotal(invoice.draft?"Grand total":"Total amount",invoice.totalAmount,true);
    sheet.append(totals);
    if(invoice.draft){
        sheet.append(element("p","Invoice summary calculation only; printing does not save or update a billing record.","print-note"));
    }else{
        sheet.append(element("p","Generated from the Unified Billing System invoice record.","print-note"));
    }

    document.body.append(sheet);
    document.body.classList.add("ubs-printing");
    const oldTitle=document.title;
    document.title="Invoice "+invoice.invoiceNumber;
    window.addEventListener("afterprint",()=>{
        sheet.remove();
        document.body.classList.remove("ubs-printing");
        document.title=oldTitle;
    },{once:true});
    window.print();
}

async function ubsPrintSavedInvoice(number,button,onError){
    if(button.disabled)return;
    button.disabled=true;
    try{
        const invoice=await ubsRequest("/api/invoices/"+encodeURIComponent(number));
        ubsPrintInvoice(invoice);
    }catch(error){onError(error.message);}
    finally{button.disabled=false;}
}

// Load saved values for editing a user's role and permissions.
if(UBS_PAGE==="assign_role.html"){
    const form=document.getElementById("assignRoleForm");
    const selector=form.querySelector("#user");
    const role=form.querySelector("#role");
    const checks=[...form.querySelectorAll('input[name="permissions"]')];
    function loadRole(){
        const selected=selector.selectedOptions[0];
        role.value=selected?.dataset.role||"";
        const permissions=JSON.parse(selected?.dataset.permissions||"[]");
        checks.forEach(box=>box.checked=permissions.includes(box.value));
    }
    selector.addEventListener("change",loadRole);
    document.querySelectorAll("[data-role-user]").forEach(button=>{
        button.addEventListener("click",()=>{
            selector.value=button.dataset.roleUser;
            loadRole();
            form.scrollIntoView({behavior:"smooth",block:"start"});
            selector.focus({preventScroll:true});
        });
    });
    loadRole();
}

document.querySelectorAll('form[method="post"]').forEach(form=>{
  const field=document.createElement("input");field.type="hidden";field.name="_csrf";field.value=CSRF;form.append(field);
});
document.getElementById("confirmLogout")?.addEventListener("click",async e=>{
  e.preventDefault();
  try{const r=await ubsFetch("/logout",{method:"POST"});if(!r.ok)throw new Error("Logout failed");location.href="/logout_success.html";}
  catch(error){alert(error.message);}
});


/* script.js */
if (["assign_role.html", "create_user.html", "forgot_password.html", "index.html", "logout.html", "logout_success.html", "role_success.html", "user_success.html"].includes(UBS_PAGE)) {
(() => {
console.log("JavaScript connected successfully");

function changeColor() {
    document.getElementById("heading").style.color = "yellow";
}
function showUsername() {
    let username = document.getElementById("username").value;
    document.getElementById("result").innerText = "Welcome " + username;
}
function passwordValidationMessage(field) {
    const password = field.value;
    const minimum = field.minLength > 0 ? field.minLength : 6;
    const length = Array.from(password).length;
    if (length < minimum || length > 128) {
        return "Password must contain " + minimum + "–128 characters.";
    }
    if (!/[A-Z]/.test(password) ||
        (password.match(/[0-9]/g) || []).length < 2 ||
        (password.match(/[\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]/g) || []).length < 2) {
        return "Password must contain at least 1 uppercase letter, 2 numbers and 2 special characters.";
    }
    return "";
}
function checkPassword() {
    const field = document.getElementById("password");
    const message = document.getElementById("passwordMessage");
    if (!field || !message) return;
    const error = passwordValidationMessage(field);
    message.textContent = error || "Password requirements met.";
    message.style.color = error ? "red" : "green";
}
function showPassword() {
    let password = document.getElementById("password");
    if (password.type === "password") {
        password.type = "text";
    } else {
        password.type = "password";
    }
}
function login() { return true; }
let photoUrl;
function previewPhoto() {
    let photo = document.getElementById("photo").files[0];
    if (photo) {
        if (photoUrl) URL.revokeObjectURL(photoUrl);
        photoUrl = URL.createObjectURL(photo);
        document.getElementById("profilePreview").src = photoUrl;
    }
}
function validateUser() {
    const password = document.getElementById("password");
    const confirmation = document.getElementById("confirm-password");
    const error = passwordValidationMessage(password);
    if (error) {
        alert(error);
        return false;
    }
    if (password.value !== confirmation.value) {
        alert("Passwords do not match");
        return false;
    }
    return true;
}

window.changeColor=changeColor;
window.showUsername=showUsername;
window.checkPassword=checkPassword;
window.showPassword=showPassword;
window.validateUser=validateUser;
window.previewPhoto=previewPhoto;
})();
}


/* ubs-sidebar.js */
if (["assign_role.html", "create_customer.html", "create_user.html", "dashboard.html", "deactivate_customer.html", "logout.html", "pricing.html", "role_success.html", "search_customer.html", "sprint2.html", "subscription.html", "generate_invoice.html", "invoice_summary.html", "invoice_history.html", "payment.html", "payment_status.html", "update_customer.html", "usage_charges.html", "saved_usage.html", "enter_usage.html", "usage_history.html", "user_success.html"].includes(UBS_PAGE)) {
(() => {
document.addEventListener("DOMContentLoaded", function () {
  const sidebar = document.getElementById("ubsSidebar");
  const collapse = document.getElementById("ubsCollapseBtn");
  if (!sidebar) return;

  const mobile = window.matchMedia("(max-width: 760px)");
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "ubs-mobile-toggle";
  toggle.setAttribute("aria-label", "Open navigation");
  toggle.title = "Open navigation";
  toggle.textContent = "☰";
  document.body.appendChild(toggle);

  function closeMobile() {
    sidebar.classList.remove("ubs-mobile-open");
    toggle.setAttribute("aria-label", "Open navigation");
    toggle.title = "Open navigation";
    toggle.textContent = "☰";
  }
  toggle.addEventListener("click", function () {
    sidebar.classList.toggle("ubs-mobile-open");
    const opened = sidebar.classList.contains("ubs-mobile-open");
    toggle.setAttribute("aria-label", opened ? "Close navigation" : "Open navigation");
    toggle.title = opened ? "Close navigation" : "Open navigation";
    toggle.textContent = opened ? "×" : "☰";
  });

  function setCollapsed(collapsed) {
    sidebar.classList.toggle("ubs-collapsed", collapsed);
    collapse?.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
    if (collapse) collapse.title = collapsed ? "Expand sidebar" : "Collapse sidebar";
    try { localStorage.setItem("ubsSidebarCollapsed", collapsed); } catch (e) {}
  }
  // Keep the same state when moving between pages.
  try { setCollapsed(localStorage.getItem("ubsSidebarCollapsed") === "true"); } catch (e) {}

  collapse?.addEventListener("click", function () {
    if (mobile.matches) {
      closeMobile();
      return;
    }
    setCollapsed(!sidebar.classList.contains("ubs-collapsed"));
  });

  sidebar.querySelectorAll(".ubs-nav-trigger").forEach(function (button) {
    button.addEventListener("click", function () {
      if (sidebar.classList.contains("ubs-collapsed") && !mobile.matches) {
        setCollapsed(false);
      }
      const group = button.closest(".ubs-nav-group");
      group.classList.toggle("ubs-open");
      button.setAttribute("aria-expanded", group.classList.contains("ubs-open") ? "true" : "false");
    });
  });

  const currentPath = window.location.pathname.replace(/\/+$/, "") || "/";
  sidebar.querySelectorAll("a[href]").forEach(function (link) {
    const linkPath = new URL(link.href, window.location.origin).pathname.replace(/\/+$/, "") || "/";
    if (linkPath === currentPath || (currentPath === "/" && linkPath.endsWith("/dashboard.html"))) {
      link.classList.add("ubs-active");
      const group = link.closest(".ubs-nav-group");
      if (group) {
        group.classList.add("ubs-open");
        group.querySelector(".ubs-nav-trigger")?.setAttribute("aria-expanded", "true");
      }
    }
    link.addEventListener("click", closeMobile);
  });

  window.addEventListener("resize", function () {
    if (!mobile.matches) closeMobile();
  });
});


})();
}


/* customers.js */
if (["create_customer.html", "deactivate_customer.html", "search_customer.html", "sprint2.html", "update_customer.html"].includes(UBS_PAGE)) {
(() => {
const fields = ["name","dob","gender","type","email","phone","alternate","address","city","state","pin"];
const el = id => document.getElementById(id);
let customerData = UBS_DATA.customers || [];
function readCustomers(){return customerData;}
function message(text,ok=false){el("message").textContent=text;el("message").style.color=ok?"#167344":"#b42318";}
const form=el("customerForm");
if(form){
 const mode=form.dataset.mode;
 el("dob").max=new Date().toLocaleDateString("en-CA");
 if(mode==="add") el("id").addEventListener("input",()=>{el("id").value=el("id").value.toUpperCase();});
 else {
  for(const c of readCustomers()){const option=document.createElement("option");option.value=c.id;option.textContent=c.id+" — "+c.name;el("id").append(option);}
  function load(){const c=readCustomers().find(c=>c.id===el("id").value);for(const field of fields)el(field).value=c?.[field]||"";for(const input of form.querySelectorAll("input")){input.setCustomValidity("");input.removeAttribute("aria-invalid");}for(const error of form.querySelectorAll(".field-error"))error.textContent="";message("");}
  el("id").addEventListener("change",load);el("id").value=new URLSearchParams(location.search).get("id")||"";load();
 }
 form.addEventListener("submit",async event=>{
  event.preventDefault();
  const id=el("id").value.trim().toUpperCase();const data=readCustomers();const index=data.findIndex(c=>c.id===id);
  const customer={id};for(const field of fields)customer[field]=el(field).value.trim();
  if(!/^CUST[0-9]{3,}$/.test(id)||!customer.name||!customer.address||!customer.city||!customer.state){message("Enter a valid ID and all required details.");return;}
  if(mode==="add"&&index!==-1){message("Customer ID already exists.");return;}
  if(mode==="update"&&index===-1){message("Customer not found.");return;}
  if(!confirm(mode==="add"?"Register this customer?":"Save these changes?"))return;
  
  try{customerData=await ubsRequest("/api/customers/"+encodeURIComponent(id),mode==="add"?"POST":"PUT",customer);message(mode==="add"?"Customer registered successfully. Find the record in Search.":"Customer updated successfully.",true);if(mode==="add")form.reset();}catch(error){message(error.message);}
 });
}
const records=el("records");
if(records){
 function render(){const query=el("search").value.trim().toLowerCase();const data=readCustomers().filter(c=>c.id.toLowerCase().includes(query)||c.name.toLowerCase().includes(query));el("rows").replaceChildren();el("count").textContent=data.length+" customer(s) found";
 for(const c of data){const row=document.createElement("tr");for(const value of [c.id,c.name,c.email,c.phone,c.active?"Active":"Inactive"]){const cell=row.insertCell();cell.textContent=value;}row.cells[4].className="status "+(c.active?"active":"inactive");const button=document.createElement("button");button.type="button";button.textContent=records.dataset.mode==="search"?"Edit":c.active?"Deactivate":"Activate";if(records.dataset.mode==="status"&&c.active)button.className="danger";button.addEventListener("click",async ()=>{if(records.dataset.mode==="search"){location.href="update_customer.html?id="+encodeURIComponent(c.id);return;}if(confirm((c.active?"Deactivate ":"Activate ")+c.name+"?")){const latest=readCustomers();const target=latest.find(item=>item.id===c.id);if(target){try{customerData=await ubsRequest("/api/customers/"+encodeURIComponent(c.id),"PATCH",{active:!target.active});render();}catch(error){alert(error.message);}}}});row.insertCell().append(button);el("rows").append(row);}}
 el("search").addEventListener("input",render);render();
}
if(el("total")){const data=readCustomers();el("total").textContent=data.length;el("active").textContent=data.filter(c=>c.active).length;el("inactive").textContent=data.filter(c=>!c.active).length;}


})();
}


/* validation.js */
if (["create_customer.html", "create_user.html", "forgot_password.html", "index.html", "update_customer.html"].includes(UBS_PAGE)) {
(() => {
// Shared validation and password visibility for all forms.
const eye = '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
const eyeOff = eye.replace('</svg>','<path d="M3 3l18 18"/></svg>');
for (const field of document.querySelectorAll('input[type="password"]')) {
    const wrapper = document.createElement('div');
    wrapper.className = 'password-field';
    field.before(wrapper); wrapper.append(field);
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'eye-toggle';
    button.setAttribute('aria-label','Show password'); button.setAttribute('aria-pressed','false');
    button.innerHTML = eye; wrapper.append(button);
    button.addEventListener('click', () => {
        const visible = field.type === 'password';
        field.type = visible ? 'text' : 'password';
        button.innerHTML = visible ? eyeOff : eye;
        button.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
        button.setAttribute('aria-pressed', String(visible));
    });
}
for (const field of document.querySelectorAll('input[type="email"], input[type="tel"]')) {
    const email = field.type === 'email';
    const error = document.createElement('span');
    error.className = 'field-error'; error.id = field.id + '-error';
    error.setAttribute('aria-live','polite'); field.after(error);
    field.setAttribute('aria-describedby',error.id);
    if (!email) { field.inputMode = 'numeric'; field.maxLength = 10; }
    function validate() {
        let message = '';
        if (!field.value && field.required) message = email ? 'Enter a valid email ID.' : 'Enter a 10-digit phone number.';
        else if (field.value && email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(field.value)) message = 'Enter a valid email ID (example: name@example.com).';
        else if (field.value && !email && !/^[0-9]{10}$/.test(field.value)) message = 'Enter exactly 10 digits.';
        field.setCustomValidity(message); error.textContent = message;
        field.setAttribute('aria-invalid',String(Boolean(message)));
    }
    field.addEventListener('input', () => {
        if (!email && /[^0-9]/.test(field.value)) {
            field.value = field.value.replace(/[^0-9]/g,'');
            validate(); error.textContent = 'Only digits (0–9) are allowed.'; return;
        }
        validate();
    });
    field.addEventListener('blur',validate);
    field.addEventListener('change',validate);
    field.addEventListener('invalid',validate);
    // Validate programmatically populated fields before the form's own handler.
    field.form?.addEventListener('submit',event => {
        validate(); if (!field.checkValidity()) { event.preventDefault(); event.stopImmediatePropagation(); field.reportValidity(); }
    },true);
    field.form?.addEventListener('reset',()=>{field.setCustomValidity('');error.textContent='';field.removeAttribute('aria-invalid');});
}


})();
}


/* pricing/invoice.js */
if (["pricing.html"].includes(UBS_PAGE)) {
(() => {
const pricingForm = document.getElementById("pricingForm");
const pricingTable = document.getElementById("pricingTable");
const searchInput = document.getElementById("searchInput");
const historyList = document.getElementById("historyList");

const planName = document.getElementById("planName");
const oldPrice = document.getElementById("oldPrice");
const newPrice = document.getElementById("newPrice");
const effectiveDate = document.getElementById("effectiveDate");
const status = document.getElementById("status");
const editId = document.getElementById("editId");

const submitBtn = document.getElementById("submitBtn");
const cancelBtn = document.getElementById("cancelBtn");

let pricingRules = UBS_DATA.rules || [];
let history = UBS_DATA.history || [];
async function changePricing(data) {
    const stored = await ubsRequest("/api/pricing","POST",data);
    pricingRules=stored.rules; history=stored.history;
    displayPricingRules(); displayHistory();
}
// Today's date in local time (YYYY-MM-DD)
function getToday() {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().split("T")[0];
}

// Price to use for billing on a given date.
// Only approved rules that are already effective are used.
function getEffectivePrice(plan, billingDate) {
    const matches = pricingRules
        .filter(rule =>
            rule.name === plan &&
            rule.status === "Approved" &&
            rule.date <= billingDate
        )
        .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

    return matches.length ? matches[0].newPrice : null;
}

// Rules that match the search box
function getSearchResults() {
    const searchValue = searchInput.value.toLowerCase();

    return pricingRules.filter(rule =>
        rule.name.toLowerCase().includes(searchValue) ||
        rule.status.toLowerCase().includes(searchValue)
    );
}

function displayPricingRules(data = getSearchResults()) {

    pricingTable.innerHTML = "";

    if (data.length === 0) {
        pricingTable.innerHTML = `
            <tr>
                <td colspan="6" class="empty-message">
                    No pricing rules found
                </td>
            </tr>
        `;
        updateStats();
        return;
    }

    data.forEach(rule => {

        const row = document.createElement("tr");

        const nameCell = document.createElement("td");
        nameCell.textContent = rule.name;

        const oldCell = document.createElement("td");
        oldCell.textContent = "₹" + rule.oldPrice;

        const newCell = document.createElement("td");
        newCell.textContent = "₹" + rule.newPrice;

        const dateCell = document.createElement("td");
        dateCell.textContent = rule.date;

        const statusCell = document.createElement("td");
        const badge = document.createElement("span");
        badge.className = "status " + rule.status;
        badge.textContent = rule.status;
        statusCell.appendChild(badge);

        const actionCell = document.createElement("td");

        const editButton = document.createElement("button");
        editButton.className = "edit-btn";
        editButton.textContent = "Edit";
        editButton.addEventListener("click", () => editPricing(rule.id));

        const deleteButton = document.createElement("button");
        deleteButton.className = "delete-btn";
        deleteButton.textContent = "Delete";
        deleteButton.addEventListener("click", () => deletePricing(rule.id));

        actionCell.appendChild(editButton);
        // Approved prices are kept as a record, so they cannot be deleted
        if (rule.status !== "Approved") {
            actionCell.appendChild(deleteButton);
        }

        if (rule.status === "Pending") {
            const approveButton = document.createElement("button");
            approveButton.className = "approve-btn";
            approveButton.textContent = "Approve";
            approveButton.addEventListener("click", () => approvePricing(rule.id));
            actionCell.appendChild(approveButton);
        }

        row.append(
            nameCell,
            oldCell,
            newCell,
            dateCell,
            statusCell,
            actionCell
        );

        pricingTable.appendChild(row);
    });

    updateStats();
}

function updateStats() {

    document.getElementById("totalPlans").textContent =
        pricingRules.length;

    document.getElementById("approvedPlans").textContent =
        pricingRules.filter(rule =>
            rule.status === "Approved"
        ).length;

    document.getElementById("pendingPlans").textContent =
        pricingRules.filter(rule =>
            rule.status === "Pending"
        ).length;
}

pricingForm.addEventListener("submit", async function(event) {

    event.preventDefault();

    const name = planName.value.trim();
    const oldValue = Number(oldPrice.value);
    const newValue = Number(newPrice.value);
    const date = effectiveDate.value;
    const approval = status.value;

    if (!name || !date) {
        alert("Please fill all required fields.");
        return;
    }

    if (
        !Number.isFinite(oldValue) ||
        !Number.isFinite(newValue) ||
        oldValue < 0 ||
        newValue <= 0
    ) {
        alert("Please enter valid prices.");
        return;
    }

    if (date < getToday()) {
        alert("Effective date cannot be in the past.");
        return;
    }

    try {
        await changePricing({action:"save",id:Number(editId.value)||null,name,oldPrice:oldValue,newPrice:newValue,date,status:approval});
        alert("Pricing rule saved successfully.");
        resetForm();
    } catch(error) { alert(error.message); }

});

function editPricing(id) {

    const rule = pricingRules.find(item =>
        item.id === id
    );

    if (!rule) return;

    editId.value = rule.id;
    planName.value = rule.name;
    oldPrice.value = rule.status === "Approved"
        ? rule.newPrice
        : rule.oldPrice;
    newPrice.value = rule.newPrice;
    effectiveDate.value = rule.date;
    status.value = rule.status;

    document.getElementById("formTitle").textContent =
        "Edit Pricing Rule";

    submitBtn.textContent = "Update Pricing Rule";
    cancelBtn.hidden = false;

    window.scrollTo({
        top: 0,
        behavior: "smooth"
    });
}

async function approvePricing(id) {
    if (!confirm("Approve this pricing rule?")) return;
    try { await changePricing({action:"approve",id}); alert("Pricing approved successfully!"); }
    catch(error) { alert(error.message); }
}
async function deletePricing(id) {
    if (!confirm("Are you sure you want to delete this pricing rule?")) return;
    try { await changePricing({action:"delete",id}); alert("Pricing rule deleted successfully!"); }
    catch(error) { alert(error.message); }
}
function resetForm() {

    pricingForm.reset();

    editId.value = "";

    document.getElementById("formTitle").textContent =
        "Add Pricing Rule";

    submitBtn.textContent = "Add Pricing Rule";

    cancelBtn.hidden = true;
}

cancelBtn.addEventListener("click", resetForm);

searchInput.addEventListener("input", function() {

    displayPricingRules();
});

function displayHistory() {

    historyList.innerHTML = "";

    if (history.length === 0) {
        historyList.innerHTML =
            "<li>No pricing history available.</li>";
        return;
    }

    history.forEach(item => {

        const li = document.createElement("li");

        li.textContent =
            item.message + " | " + item.time;

        historyList.appendChild(li);
    });
}

displayPricingRules();
displayHistory();

})();
}


/* subscription/subscription.js */
if (["subscription.html"].includes(UBS_PAGE)) {
(() => {

// Plan details

const planDetails = {

    "Basic Plan": {
        price: 199,
        frequency: "Monthly"
    },

    "Standard Plan": {
        price: 499,
        frequency: "Quarterly"
    },

    "Premium Plan": {
        price: 999,
        frequency: "Yearly"
    },

    "Enterprise Plan": {
        price: 1999,
        frequency: "Yearly"
    }

};


// Get HTML elements

const planName = document.getElementById("planName");
const planPrice = document.getElementById("planPrice");
const billingFrequency = document.getElementById("billingFrequency");
const planForm = document.getElementById("planForm");
const planTable = document.getElementById("planTable");
const message = document.getElementById("message");


// Store subscription plans

let plans = UBS_DATA.plans || [];

// Automatically change price and frequency

planName.addEventListener("change", function () {

    const selectedPlan = planName.value;

    if (planDetails[selectedPlan]) {

        planPrice.value = planDetails[selectedPlan].price;

        billingFrequency.value =
            planDetails[selectedPlan].frequency;

    } else {

        planPrice.value = "";
        billingFrequency.value = "";

    }

    billingFrequency.classList.toggle("frequency-selected", Boolean(billingFrequency.value));

});


// Save subscription plan

planForm.addEventListener("submit", async function (event) {

    event.preventDefault();

    const name = planName.value;
    const price = Number(planPrice.value);
    const frequency = billingFrequency.value;

    // Validation

    if (!name || !price || price <= 0 || !frequency) {

        message.innerText = "Please select a valid plan.";
        message.style.color = "red";

        return;
    }

    // Duplicate validation

    const duplicate = plans.some(function (plan) {
        return plan.name === name &&
               plan.frequency === frequency;
    });

    if (duplicate) {

        message.innerText = "This plan already exists!";
        message.style.color = "red";

        return;
    }

    // Create plan object

    const newPlan = {
        name: name,
        price: price,
        frequency: frequency,
        status: "Active"
    };

    try {
        plans = await ubsRequest("/api/plans","POST",{...newPlan,action:"create"});
        displayPlans();
        message.innerText = "Subscription Plan Saved Successfully!";
        message.style.color = "green";
    } catch(error) {
        message.innerText = error.message;
        message.style.color = "red";
        return;
    }

    planForm.reset();
    billingFrequency.classList.remove("frequency-selected");

});


// Display plans in table

function displayPlans() {

    planTable.innerHTML = "";

    plans.forEach(function (plan, index) {

        const row = document.createElement("tr");

        const nameCell = document.createElement("td");
        nameCell.textContent = plan.name;

        const priceCell = document.createElement("td");
        priceCell.textContent = "₹" + plan.price;

        const frequencyCell = document.createElement("td");
        const frequencyBadge = document.createElement("span");
        frequencyBadge.className = "frequency-badge";
        frequencyBadge.textContent = plan.frequency;
        frequencyCell.appendChild(frequencyBadge);

        const statusCell = document.createElement("td");
        statusCell.textContent = plan.status;

        const actionCell = document.createElement("td");

        const button = document.createElement("button");

        button.className = "action-btn";

        button.textContent =
            plan.status === "Active" ? "Deactivate" : "Activate";

        button.addEventListener("click", function () {

            toggleStatus(index);

        });

        actionCell.appendChild(button);

        row.appendChild(nameCell);
        row.appendChild(priceCell);
        row.appendChild(frequencyCell);
        row.appendChild(statusCell);
        row.appendChild(actionCell);

        planTable.appendChild(row);

    });

}


// Activate / Deactivate plan

async function toggleStatus(index) {
    const plan = plans[index];
    try {
        plans = await ubsRequest("/api/plans","POST",{action:"status", name:plan.name,status:plan.status==="Active"?"Inactive":"Active"});
        displayPlans();
    } catch(error) {message.innerText=error.message;message.style.color="red";}
}

// Display saved subscription plans when the page loads.
displayPlans();


})();
}


/* uc16/invoice.js */
if (["generate_invoice.html"].includes(UBS_PAGE)) {
(() => {

let customers = {};

const form = document.getElementById("invoiceForm");

const customerId = document.getElementById("customerId");

const customerName = document.getElementById("customerName");

const customerStatus = document.getElementById("customerStatus");

const itemTable = document.getElementById("itemTable");

const message = document.getElementById("message");

const invoiceNumber = document.getElementById("invoiceNumber");
const generateButton = document.querySelector(".generate-btn");
let saving = false;


async function api(url, options = {}) {
    const response = await ubsFetch(url, options);
    const data = await response.json().catch(() => ({message: "Server error (" + response.status + ")."}));
    if (!response.ok) {
        throw new Error(data.message || "Request failed.");
    }
    return data;
}

async function loadCustomers() {
    const records = await api("/api/invoice-customers");
    customers = Object.create(null);
    customerId.replaceChildren(new Option("Select Customer", ""));
    records.forEach(function (customer) {
        customers[customer.id] = customer;
        customerId.appendChild(new Option(customer.id, customer.id));
    });
}


function setInvoiceDate() {

    const today = new Date();

    const year = today.getFullYear();

    const month = String(today.getMonth() + 1).padStart(2, "0");

    const day = String(today.getDate()).padStart(2, "0");

    document.getElementById("invoiceDate").value =
        `${year}-${month}-${day}`;

}




customerId.addEventListener("change", function () {
    invoiceNumber.value = "";

    const customer = customers[customerId.value];

    if (customer) {

        customerName.value = customer.name;

        customerStatus.value = customer.status;

        if (customer.status === "Active") {

            customerStatus.style.color = "green";

            message.innerText = "";

        } else {

            customerStatus.style.color = "red";

            showMessage("Selected customer is inactive.", false);

        }

    } else {

        customerName.value = "";

        customerStatus.value = "";

        message.innerText = "";

    }

});



function addItem() {

    const row = document.createElement("tr");

    row.innerHTML = `

        <td>
            <input type="text" class="itemName"
                   placeholder="Enter item name" required>
        </td>

        <td>
            <input type="number" class="quantity"
                   min="1" step="1" value="1" required>
        </td>

        <td>
            <input type="number" class="price"
                   min="0.01" step="0.01"
                   placeholder="Enter price" required>
        </td>

        <td>
            <input type="text" class="amount"
                   value="0.00" readonly>
        </td>

        <td>
            <button type="button" class="remove-btn">
                Remove
            </button>
        </td>

    `;

    itemTable.appendChild(row);


  

    row.querySelector(".quantity")
        .addEventListener("input", calculateTotal);


    
    row.querySelector(".price")
        .addEventListener("input", calculateTotal);


    

    row.querySelector(".remove-btn")
        .addEventListener("click", function () {

            row.remove();

            calculateTotal();

        });

}




document.getElementById("addItem")
    .addEventListener("click", addItem);



function calculateTotal() {

    let totalPaise = 0;

    const rows = itemTable.querySelectorAll("tr");

    rows.forEach(function (row) {

        const quantity = Number(
            row.querySelector(".quantity").value
        );

        const price = Number(
            row.querySelector(".price").value
        );

        let amountPaise = 0;

        if (quantity > 0 && price > 0) {

            amountPaise = Math.round(price * 100) * quantity;

        }

        row.querySelector(".amount").value =
            (amountPaise / 100).toFixed(2);

        totalPaise += amountPaise;

    });

    const total = totalPaise / 100;

    document.getElementById("totalAmount").innerText =
        total.toFixed(2);

    return total;

}




function showMessage(text, success) {

    message.innerText = text;

    message.style.color = success ? "green" : "red";

}




form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (saving) return;

    const customer = customers[customerId.value];

    const startDate = document.getElementById("startDate").value;

    const endDate = document.getElementById("endDate").value;


    
    if (!customer || customer.status !== "Active") {

        showMessage("Please select an active customer.", false);

        return;

    }


    

    if (!startDate || !endDate || startDate > endDate) {

        showMessage("Please select a valid billing period.", false);

        return;

    }


   

    const rows = itemTable.querySelectorAll("tr");

    if (rows.length === 0) {

        showMessage("Please add at least one line item.", false);

        return;

    }

    const lineItems = [];

    for (const row of rows) {

        const itemName = row.querySelector(".itemName").value.trim();

        const quantity = Number(
            row.querySelector(".quantity").value
        );

        const price = Number(
            row.querySelector(".price").value
        );

        if (!itemName ||
            !Number.isInteger(quantity) ||
            quantity <= 0 ||
            !Number.isFinite(price) ||
            price <= 0) {

            showMessage("Please enter valid line item details.", false);

            return;

        }

        lineItems.push({

            itemName: itemName,

            quantity: quantity,

            price: price

        });

    }

    const invoice = {
        invoiceDate: document.getElementById("invoiceDate").value,
        customerId: customerId.value,
        startDate: startDate,
        endDate: endDate,
        items: lineItems
    };

    saving = true;
    const controls = Array.from(form.elements).filter(control => !control.disabled);
    controls.forEach(control => control.disabled = true);
    let result;
    try {
        result = await api("/api/invoices", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify(invoice)
        });
    } catch (error) {
        showMessage("Unable to confirm invoice save: " + error.message +
                    " Check saved invoices before retrying.", false);
        return;
    } finally {
        saving = false;
        controls.forEach(control => control.disabled = false);
    }

    resetForm();
    invoiceNumber.value = result.invoiceNumber;
    showMessage(result.message, true);
    try {
        await displayInvoices();
    } catch (error) {
        showMessage(result.message + " Refresh to update the saved invoice list.", true);
    }
});



async function displayInvoices() {

    const invoices = await api("/api/invoices");

    const invoiceList = document.getElementById("invoiceList");

    invoiceList.innerHTML = "";

    invoices.forEach(function (invoice) {

        const row = document.createElement("tr");

        const values = [

            invoice.invoiceNumber,

            invoice.customerId,

            invoice.customerName,

            invoice.startDate + " to " + invoice.endDate,

            "₹" + invoice.totalAmount.toFixed(2)

        ];

        values.forEach(function (value) {

            const cell = document.createElement("td");

            cell.textContent = value;

            row.appendChild(cell);

        });

        const actionCell = document.createElement("td");

        const viewButton = document.createElement("button");

        viewButton.textContent = "View";

        viewButton.className = "view-btn";

        viewButton.addEventListener("click", function () {

            viewInvoice(invoice.invoiceNumber);

        });

        actionCell.appendChild(viewButton);
        const printButton=document.createElement("button");
        printButton.type="button";
        printButton.className="view-btn ubs-saved-print";
        printButton.textContent="Print";
        printButton.addEventListener("click",()=>ubsPrintSavedInvoice(
            invoice.invoiceNumber,printButton,error=>showMessage(error,false)
        ));
        actionCell.appendChild(printButton);

        row.appendChild(actionCell);

        invoiceList.appendChild(row);

    });

}


async function viewInvoice(number) {
    let invoice;
    try {
        invoice = await api("/api/invoices/" + encodeURIComponent(number));
    } catch (error) {
        showMessage(error.message, false);
        return;
    }
    const invoiceNumber = number;
    const details = document.getElementById("invoiceDetails");

    details.innerHTML = "";

    const heading = document.createElement("h3");

    heading.textContent = "Invoice Details - " + invoiceNumber;

    details.appendChild(heading);

    const customer = document.createElement("p");

    customer.textContent = "Customer: " + invoice.customerName;

    details.appendChild(customer);

    invoice.items.forEach(function (item) {

        const line = document.createElement("p");

        line.textContent =
            item.itemName + " | " +
            item.quantity + " × ₹" +
            item.price.toFixed(2) + " = ₹" +
            item.amount.toFixed(2);

        details.appendChild(line);

    });

    const total = document.createElement("h3");

    total.textContent =
        "Total Amount: ₹" + invoice.totalAmount.toFixed(2);

    details.appendChild(total);

}


function resetForm() {
    form.reset();
    invoiceNumber.value = "";
    customerName.value = "";
    customerStatus.value = "";
    customerStatus.style.color = "";
    itemTable.innerHTML = "";
    document.getElementById("invoiceDetails").innerHTML = "";
    message.innerText = "";
    setInvoiceDate();
    addItem();
    calculateTotal();
}

document.querySelector(".reset-btn").addEventListener("click", function (event) {
    event.preventDefault();
    if (!saving) resetForm();
});

form.addEventListener("input", function () {
    // The number of the next invoice is assigned by the server when saved.
    invoiceNumber.value = "";
});

async function initialize() {
    resetForm();
    generateButton.disabled = true;
    try {
        await loadCustomers();
        await displayInvoices();
        generateButton.disabled = false;
    } catch (error) {
        showMessage("Unable to load application: " + error.message, false);
    }
}

initialize();


})();
}


/* uc17/invoice_generation.js */
if (["invoice_summary.html"].includes(UBS_PAGE)) {
(() => {
// Today's date in local time
const today = new Date();
today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
document.getElementById("invoiceDate").value = today.toISOString().split("T")[0];
function addProduct() {
    let table = document.getElementById("productTable");
    let row = table.insertRow();
    row.innerHTML = `
        <td>
            <input type="text" placeholder="Product Name">
        </td>
        <td>
            <input type="number" class="price"
            min="0" step="0.01" placeholder="Price">
        </td>
        <td>
            <input type="number" class="quantity"
            min="1" step="1" value="1">
        </td>
        <td class="amount">₹0.00</td>
        <td>
            <button class="delete"
            data-ubs-click="remove-product">Delete</button>
        </td>
    `;
}
function removeProduct(button) {
    button.closest("tr").remove();
    calculateTotal();
}
async function printinvoice(){
    const button=document.querySelector('[data-ubs-click="print-invoice"]');
    if(button.disabled)return;
    const errorEl=document.getElementById("errorMessage");
    const invoiceNumber=document.getElementById("summaryInvoiceNumber").value.trim();
    const customerId=document.getElementById("summaryCustomerId").value.trim();
    const customerName=document.getElementById("summaryCustomerName").value.trim();
    const invoiceDate=document.getElementById("invoiceDate").value;
    const rows=[...document.querySelectorAll("#productTable tr")];
    const error=checkInputs();
    if(error){errorEl.textContent=error;return;}
    if(!invoiceNumber||!customerId||!customerName||!invoiceDate){
        errorEl.textContent="Enter invoice number, date, customer ID and customer name before printing.";
        return;
    }
    if(!rows.length){
        errorEl.textContent="Add at least one product before printing.";
        return;
    }
    const items=rows.map(row=>({
        itemName:row.querySelector('input[type="text"]').value.trim(),
        price:Number(row.querySelector(".price").value),
        quantity:Number(row.querySelector(".quantity").value)
    }));
    if(items.some(i=>!i.itemName||!Number.isFinite(i.price)||i.price<=0||!Number.isInteger(i.quantity)||i.quantity<1)){
        errorEl.textContent="Enter a product name, positive price and whole quantity for every product.";
        return;
    }
    const discount=Number(document.getElementById("discount").value)||0;
    const gst=Number(document.getElementById("gst").value)||0;
    button.disabled=true;
    errorEl.textContent="";
    try{
        const r=await ubsRequest("/api/invoice-summary","POST",{items,discount,gst});
        items.forEach((item,i)=>{item.amount=r.amounts[i];});
        rows.forEach((row,i)=>{row.querySelector(".amount").textContent="₹"+r.amounts[i].toFixed(2);});
        for(const [id,value] of [["subtotal",r.subtotal],["discountAmount",r.discount],["gstAmount",r.gst],["grandTotal",r.total]]){
            document.getElementById(id).textContent="₹"+value.toFixed(2);
        }
        ubsPrintInvoice({invoiceNumber,invoiceDate,customerId,customerName,items,
            draft:true,totalAmount:r.total,summary:{
                subtotal:r.subtotal,discount:r.discount,gst:r.gst,
                discountPercent:discount,gstPercent:gst
            }});
    }catch(error){errorEl.textContent=error.message;}
    finally{button.disabled=false;}
}
function roundMoney(value) {
    return Math.round((value + Number.EPSILON) * 100) / 100;
}

// Returns an error message, or "" when all values are valid
function checkInputs() {
    for (const input of document.querySelectorAll(".price, .quantity, #discount, #gst")) {
        const value = Number(input.value);

        if (input.validity.badInput || value < 0) {
            return "Values cannot be negative or invalid.";
        }
        if (input.matches(".quantity") && (!Number.isInteger(value) || value < 1)) {
            return "Quantity must be a whole number, 1 or more.";
        }
        if (input.matches("#discount, #gst") && value > 100) {
            return "Discount and GST must be between 0 and 100.";
        }
    }
    return "";
}

function calculateTotal() {
    const error = checkInputs();
    document.getElementById("errorMessage").textContent = error;

    // Do not show a total for invalid values
    if (error) {
        ["subtotal", "discountAmount", "gstAmount", "grandTotal"].forEach(function(id) {
            document.getElementById(id).textContent = "--";
        });
        return;
    }

    let rows = document.querySelectorAll("#productTable tr");
    let subtotal = 0;
    rows.forEach(function(row) { 
        let price = Number(row.querySelector(".price").value) || 0;

        let quantity = Number(row.querySelector(".quantity").value) || 0;

        let amount = roundMoney(price * quantity);

        row.querySelector(".amount").textContent =
            "₹" + amount.toFixed(2);

        subtotal += amount;

    });


    let discountPercent =
        Number(document.getElementById("discount").value) || 0;

    let gstPercent =
        Number(document.getElementById("gst").value) || 0;



    let discountAmount = roundMoney(subtotal * discountPercent / 100);

    let taxableAmount = subtotal - discountAmount;

    let gstAmount = roundMoney(taxableAmount * gstPercent / 100);

    let grandTotal = taxableAmount + gstAmount;


    document.getElementById("subtotal").textContent =
        "₹" + subtotal.toFixed(2);

    document.getElementById("discountAmount").textContent =
        "₹" + discountAmount.toFixed(2);

    document.getElementById("gstAmount").textContent =
        "₹" + gstAmount.toFixed(2);

    document.getElementById("grandTotal").textContent =
        "₹" + grandTotal.toFixed(2);

}


// Automatically calculate when values change
document.addEventListener("input", function(event) {

    if (event.target.matches(
        ".price, .quantity, #discount, #gst"
    )) {

        calculateTotal();

    }


});

async function calculateServerTotal(){
  calculateTotal();
  if(checkInputs()) return;
  const items=[...document.querySelectorAll("#productTable tr")].map(row=>({price:Number(row.querySelector(".price").value)||0,quantity:Number(row.querySelector(".quantity").value)||1}));
  try {
    const r=await ubsRequest("/api/invoice-summary","POST",{items,discount:Number(document.getElementById("discount").value)||0,gst:Number(document.getElementById("gst").value)||0});
    for(const [id,value] of [["subtotal",r.subtotal],["discountAmount",r.discount],["gstAmount",r.gst],["grandTotal",r.total]]) document.getElementById(id).textContent="₹"+value.toFixed(2);
  }catch(error){document.getElementById("errorMessage").textContent=error.message;}
}

// Load an existing invoice into the same draft/print fields; no stored totals are changed.
const summaryNumber=document.getElementById("summaryInvoiceNumber");
const summaryList=document.getElementById("summaryInvoiceList");
ubsRequest("/api/invoices").then(rows=>{
    rows.forEach(invoice=>summaryList.append(new Option(invoice.invoiceNumber,invoice.invoiceNumber)));
}).catch(error=>{document.getElementById("errorMessage").textContent=error.message;});
summaryNumber.addEventListener("change",async()=>{
    const number=summaryNumber.value.trim();
    if(![...summaryList.options].some(o=>o.value===number))return;
    try {
        const i=await ubsRequest("/api/invoices/"+encodeURIComponent(number));
        document.getElementById("summaryCustomerId").value=i.customerId;
        document.getElementById("summaryCustomerName").value=i.customerName;
        document.getElementById("invoiceDate").value=i.invoiceDate;
        const table=document.getElementById("productTable");table.replaceChildren();
        i.items.forEach(item=>{
            addProduct();const row=table.lastElementChild;
            row.querySelector('input[type="text"]').value=item.itemName;
            row.querySelector(".price").value=item.price;
            row.querySelector(".quantity").value=item.quantity;
        });
        document.getElementById("discount").value=0;
        document.getElementById("gst").value=0;
        calculateTotal();
    }catch(error){document.getElementById("errorMessage").textContent=error.message;}
});
window.addProduct=addProduct;
window.removeProduct=removeProduct;
window.calculateTotal=calculateTotal;
window.calculateServerTotal=calculateServerTotal;
window.printinvoice=printinvoice;
})();
}


/* uc20/invoice.js */
if (["invoice_history.html"].includes(UBS_PAGE)) {
(() => {
const byId = id => document.getElementById(id);
let allCustomers = [];
let allInvoices = [];

const money = value => "₹" + Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function getJSON(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Server error " + response.status);
    return response.json();
}

function showInvoices(list) {
    byId("invoiceTable").replaceChildren();
    for (const invoice of list) {
        const row = byId("invoiceTable").insertRow();
        const values = [invoice.invoice_id, invoice.customer_name, invoice.invoice_date,
            money(invoice.total), invoice.status];
        for (const value of values) row.insertCell().textContent = value;
        row.cells[4].className = "status " + (invoice.status==="Paid"?"Paid":invoice.status==="Cancelled"?"Cancelled":"Pending");
        const action=row.insertCell();
        const printButton=document.createElement("button");
        printButton.type="button";
        printButton.className="history-print";
        printButton.textContent="Print";
        printButton.addEventListener("click",()=>ubsPrintSavedInvoice(
            invoice.invoice_id,printButton,error=>{byId("recordCount").textContent=error;}
        ));
        action.append(printButton);
    }
    const value = list.filter(i => i.status !== "Cancelled").reduce((sum, i) => sum + i.total, 0);
    byId("totalInvoices").textContent = list.length;
    byId("totalValue").textContent = money(value);
    byId("recordCount").textContent = list.length
        ? "Showing " + list.length + " invoice records"
        : "No matching invoices found.";
}

function showCustomer() {
    const customer = allCustomers.find(c => c.customer_id === byId("customer").value);
    byId("customerDetails").classList.toggle("hidden", !customer);
    if (!customer) return;
    byId("customerId").textContent = customer.customer_id;
    byId("customerName").textContent = customer.customer_name;
    byId("customerPhone").textContent = customer.phone;
    byId("customerEmail").textContent = customer.email;
    byId("customerAddress").textContent = customer.address;
}

function searchInvoices() {
    const customer = byId("customer").value;
    const from = byId("fromDate").value;
    const to = byId("toDate").value;
    if (from && to && from > to) {
        showInvoices([]);
        byId("recordCount").textContent = "From Date cannot be after To Date.";
        return;
    }
    showInvoices(allInvoices.filter(i =>
        (!customer || i.customer_id === customer) &&
        (!from || i.invoice_date >= from) &&
        (!to || i.invoice_date <= to)));
}

function resetFilters() {
    for (const id of ["customer", "fromDate", "toDate"]) byId(id).value = "";
    showCustomer();
    showInvoices(allInvoices);
}

async function start() {
    try {
        [allCustomers, allInvoices] = await Promise.all([getJSON("/api/invoice-history/customers"), getJSON("/api/invoice-history")]);
        for (const c of allCustomers) {
            byId("customer").add(new Option(c.customer_id + " - " + c.customer_name, c.customer_id));
        }
        byId("customer").addEventListener("change", showCustomer);
        showInvoices(allInvoices);
    } catch (error) {
        byId("recordCount").textContent = "Could not load invoices: " + error.message;
    }
}

start();

window.searchInvoices=searchInvoices;
window.resetFilters=resetFilters;
})();
}


/* uc21/payment.js */
if (["payment.html"].includes(UBS_PAGE)) {
(() => {
const paymentForm = document.getElementById("paymentForm");

const invoiceNo = document.getElementById("invoiceNo");
const amount = document.getElementById("amount");
const paymentDate = document.getElementById("paymentDate");
const paymentMode = document.getElementById("paymentMode");
const transactionRef = document.getElementById("transactionRef");
const paymentNotes = document.getElementById("paymentNotes");

const invoiceDetails = document.getElementById("invoiceDetails");
const referenceNote = document.getElementById("referenceNote");

const paymentTableBody = document.getElementById("paymentTableBody");
const searchPayment = document.getElementById("searchPayment");

const message = document.getElementById("message");
const emptyMessage = document.getElementById("emptyMessage");

const totalPayments = document.getElementById("totalPayments");
const todayPayments = document.getElementById("todayPayments");
const successfulPayments = document.getElementById("successfulPayments");

const detailsModal = document.getElementById("detailsModal");
const paymentDetails = document.getElementById("paymentDetails");

const closeModal = document.getElementById("closeModal");
const closeDetails = document.getElementById("closeDetails");

const recordButton = document.getElementById("recordButton");

let invoices = [];
let payments = [];

function getTodayDate() {

    const today = new Date();

    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;

}

function formatCurrency(value) {

    return "₹" + Number(value).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });

}

function formatDate(value) {

    if (!value) return "-";

    const parts = value.split("-");

    return `${parts[2]}-${parts[1]}-${parts[0]}`;

}

async function apiRequest(url, options = {}) {

    const response = await ubsFetch(url, options);

    const data = await response.json();

    if (!response.ok) {

        throw new Error(data.message || "Request failed");

    }

    return data;

}

function showMessage(text, type) {
    message.textContent = text;
    message.className = "message " + type;
    message.hidden = false;
}

function hideMessage() {
    message.hidden = true;
    message.textContent = "";
}

function getSelectedInvoice() {
    return invoices.find(function(invoice) {
        return invoice.invoice_no === invoiceNo.value;
    });
}

function updateInvoiceDetails() {
    const invoice = getSelectedInvoice();
    invoiceDetails.replaceChildren();
    if (!invoice) {
        invoiceDetails.textContent =
            "Select an invoice to view customer and outstanding balance.";
        amount.removeAttribute("max");
        amount.placeholder = "Enter payment amount";
        return;
    }

    const details = [
        "Customer: " + invoice.customer_name,
        "Original Amount: " + formatCurrency(invoice.total_amount),
        "Paid Amount: " + formatCurrency(invoice.paid_amount),
        "Remaining Balance: " + formatCurrency(invoice.balance)
    ];

    details.forEach(function(detail) {
        const paragraph = document.createElement("p");
        paragraph.textContent = detail;
        invoiceDetails.appendChild(paragraph);
    });

    amount.max = invoice.balance;

    amount.placeholder =
        "Maximum payable: " + formatCurrency(invoice.balance);

}

function updateInvoiceOptions() {

    const previousSelection = invoiceNo.value;

    invoiceNo.replaceChildren();

    const defaultOption = document.createElement("option");

    defaultOption.value = "";
    defaultOption.textContent = "Select Invoice";

    invoiceNo.appendChild(defaultOption);

    invoices.forEach(function(invoice) {

        const option = document.createElement("option");

        option.value = invoice.invoice_no;

        option.textContent =
            `${invoice.invoice_no} - ${invoice.customer_name} ` +
            `(Balance: ${formatCurrency(invoice.balance)})`;

        if (Number(invoice.balance) <= 0) {

            option.disabled = true;

        }

        invoiceNo.appendChild(option);

    });

    if (invoices.some(function(invoice) {
        return invoice.invoice_no === previousSelection &&
               Number(invoice.balance) > 0;
    })) {

        invoiceNo.value = previousSelection;

    }

    updateInvoiceDetails();

}

function updateTransactionReference() {

    const required = paymentMode.value !== "" &&
                     paymentMode.value !== "Cash";

    transactionRef.required = required;

    referenceNote.textContent = required
        ? "Transaction reference is compulsory for this payment mode."
        : "Transaction reference is optional for Cash payments.";

}

async function loadInvoices() {

    invoices = await apiRequest("/api/payment-invoices");

    updateInvoiceOptions();

}

async function loadPayments() {

    payments = await apiRequest("/api/payments");

    displayPayments();

    updateSummary();

}

function displayPayments() {

    paymentTableBody.replaceChildren();

    const searchText = searchPayment.value.trim().toLowerCase();

    const filtered = payments.filter(function(payment) {

        return (
            payment.invoice_no.toLowerCase().includes(searchText) ||
            payment.customer_name.toLowerCase().includes(searchText) ||
            payment.payment_mode.toLowerCase().includes(searchText) ||
            (payment.transaction_ref || "").toLowerCase().includes(searchText)
        );

    });

    filtered.forEach(function(payment, index) {

        const row = document.createElement("tr");

        const values = [
            index + 1,
            payment.invoice_no,
            payment.customer_name,
            formatCurrency(payment.amount),
            formatDate(payment.payment_date),
            payment.payment_mode,
            payment.transaction_ref || "-"
        ];

        values.forEach(function(value) {

            const cell = document.createElement("td");

            cell.textContent = value;

            row.appendChild(cell);

        });

        const statusCell = document.createElement("td");

        const badge = document.createElement("span");

        badge.className = payment.status==="Successful"?"status-success":"";
        badge.textContent = payment.status;

        statusCell.appendChild(badge);

        row.appendChild(statusCell);

        const actionCell = document.createElement("td");

        const viewButton = document.createElement("button");

        viewButton.type = "button";
        viewButton.className = "view-btn";
        viewButton.textContent = "View";
        viewButton.dataset.id = payment.payment_id;

        actionCell.appendChild(viewButton);

        row.appendChild(actionCell);

        paymentTableBody.appendChild(row);

    });

    emptyMessage.hidden = filtered.length > 0;

}

function updateSummary() {

    let total = 0;
    let todayTotal = 0;
    let count = 0;

    const today = getTodayDate();

    payments.forEach(function(payment) {

        if (payment.status === "Successful") {

            total += Number(payment.amount);

            count++;

            if (payment.payment_date === today) {

                todayTotal += Number(payment.amount);

            }

        }

    });

    totalPayments.textContent = formatCurrency(total);

    todayPayments.textContent = formatCurrency(todayTotal);

    successfulPayments.textContent = count;

}

async function refreshPage() {

    await loadInvoices();

    await loadPayments();

}

function openPaymentDetails(paymentId) {

    const payment = payments.find(function(item) {

        return String(item.payment_id) === String(paymentId);

    });

    if (!payment) return;

    paymentDetails.replaceChildren();

    const details = [
        ["Payment ID", payment.payment_id],
        ["Invoice Number", payment.invoice_no],
        ["Customer Name", payment.customer_name],
        ["Amount", formatCurrency(payment.amount)],
        ["Payment Date", formatDate(payment.payment_date)],
        ["Payment Mode", payment.payment_mode],
        ["Transaction Reference", payment.transaction_ref || "Not applicable"],
        ["Notes", payment.notes || "No notes"],
        ["Status", payment.status]
    ];

    details.forEach(function(item) {

        const paragraph = document.createElement("p");

        const label = document.createElement("strong");
        label.textContent = item[0] + ": ";

        const value = document.createElement("span");
        value.textContent = item[1];

        paragraph.appendChild(label);
        paragraph.appendChild(value);

        paymentDetails.appendChild(paragraph);

    });

    detailsModal.hidden = false;

}

function closePaymentDetails() {

    detailsModal.hidden = true;

}

invoiceNo.addEventListener("change", function() {

    updateInvoiceDetails();
    hideMessage();

});

paymentMode.addEventListener("change", function() {

    updateTransactionReference();

});

paymentForm.addEventListener("submit", async function(event) {

    event.preventDefault();

    hideMessage();

    const selectedInvoice = getSelectedInvoice();

    if (!selectedInvoice) {

        showMessage("Please select a valid invoice.", "error");
        return;

    }

    const enteredAmount = Number(amount.value);

    const enteredDate = paymentDate.value;

    const selectedMode = paymentMode.value;

    const enteredReference = transactionRef.value.trim();

    const enteredNotes = paymentNotes.value.trim();

    if (!Number.isFinite(enteredAmount) || enteredAmount <= 0) {

        showMessage("Payment amount must be greater than zero.", "error");
        return;

    }

    if (enteredAmount > Number(selectedInvoice.balance)) {

        showMessage("Payment cannot exceed the outstanding balance.", "error");
        return;

    }

    if (!enteredDate || enteredDate > getTodayDate()) {

        showMessage("Please enter a valid payment date.", "error");
        return;

    }

    if (
        !["UPI", "Cash", "Card", "Bank Transfer"].includes(selectedMode)
    ) {

        showMessage("Please select a valid payment mode.", "error");
        return;

    }

    if (selectedMode !== "Cash" && !enteredReference) {

        showMessage(
            "Transaction reference is required for this payment mode.",
            "error"
        );

        return;

    }

    const paymentData = {

        invoiceNo: selectedInvoice.invoice_no,

        amount: enteredAmount,

        paymentDate: enteredDate,

        paymentMode: selectedMode,

        transactionRef: enteredReference,

        notes: enteredNotes

    };

    recordButton.disabled = true;
    recordButton.textContent = "Recording...";

    try {

        const result = await apiRequest("/api/payments", {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify(paymentData)

        });

        paymentForm.reset();

        paymentDate.value = getTodayDate();

        updateTransactionReference();

        await refreshPage();

        showMessage(result.message, "success");

    } catch (error) {

        showMessage(error.message, "error");

    } finally {

        recordButton.disabled = false;
        recordButton.textContent = "💾 Record Payment";

    }

});

searchPayment.addEventListener("input", function() {

    displayPayments();

});

paymentTableBody.addEventListener("click", function(event) {

    const button = event.target.closest(".view-btn");

    if (!button) return;

    openPaymentDetails(button.dataset.id);

});

closeModal.addEventListener("click", closePaymentDetails);

closeDetails.addEventListener("click", closePaymentDetails);

detailsModal.addEventListener("click", function(event) {

    if (event.target === detailsModal) {

        closePaymentDetails();

    }

});

document.addEventListener("keydown", function(event) {

    if (event.key === "Escape") {

        closePaymentDetails();

    }

});

paymentForm.addEventListener("reset", function() {

    setTimeout(function() {

        paymentDate.value = getTodayDate();

        updateTransactionReference();

        updateInvoiceDetails();

        hideMessage();

    }, 0);

});

async function initializePage() {

    paymentDate.max = getTodayDate();

    paymentDate.value = getTodayDate();

    updateTransactionReference();

    try {

        await refreshPage();

    } catch (error) {

        showMessage(
            "Could not load UBS data: " + error.message,
            "error"
        );

    }

}

initializePage();


})();
}


/* uc22/javascript.js */
if (["payment_status.html"].includes(UBS_PAGE)) {
(() => {
// Filter invoices by payment status and calculate the visible total.
document.addEventListener("DOMContentLoaded", function () {
    const table = document.getElementById("customer-record");
    const filteredTotal = document.getElementById("filteredtotal");
    const filterButtons = document.querySelectorAll(".filter-button");

    function filterstatus(status) {
        const rows = table.querySelectorAll("tbody tr:not(.empty-row)");
        let total = 0;
        let visibleCount = 0;

        rows.forEach(function (row) {
            const paymentStatus = row.dataset.status;
            const amountCell = row.querySelector(".amount-cell");
            const amount = Number(amountCell.dataset.amount);

            if (status === "all" || paymentStatus === status) {
                row.style.display = "";
                total += amount;
                visibleCount += 1;
            } else {
                row.style.display = "none";
            }
        });

        filteredTotal.textContent =
            "FILTERED TOTAL : ₹" +
            total.toLocaleString("en-IN", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            });

        const emptyRow = table.querySelector(".empty-row");
        if (emptyRow) {
            emptyRow.style.display = visibleCount === 0 ? "" : "none";
        }

        filterButtons.forEach(function (button) {
            button.classList.toggle("active", button.dataset.filter === status);
        });
    }

    filterButtons.forEach(function (button) {
        button.addEventListener("click", function () {
            filterstatus(button.dataset.filter);
        });
    });

    // Confirm before deleting an invoice.
    document.querySelectorAll(".delete-form").forEach(function (form) {
        form.addEventListener("submit", function (event) {
            if (!window.confirm("Are you sure you want to delete this invoice?")) {
                event.preventDefault();
            }
        });
    });

    filterstatus("all");
});


})();
}


/* usage_charges/javascript.js */
if (["usage_charges.html"].includes(UBS_PAGE)) {
(() => {

async function calculate() {

    const customer = document.getElementById("customer").value.trim();
    const quantity = document.getElementById("quantity").valueAsNumber;
    const rate = document.getElementById("rate").valueAsNumber;
    const result = document.getElementById("result");

    result.className = "error";

    // Customer ID validation
    const customerPattern = /^CUST[0-9]{3,15}$/;

    if (!customerPattern.test(customer)) {
        result.textContent =
            "Invalid Customer ID! Enter CUST followed by 3 or more digits (Example: CUST001).";
        return;
    }

    // Usage quantity validation
    if (!Number.isFinite(quantity) || quantity <= 0) {
        result.textContent =
            "Enter a usage quantity greater than zero.";
        return;
    }

    // Rate validation
    if (!Number.isFinite(rate) || rate <= 0) {
        result.textContent =
            "Enter a rate greater than zero.";
        return;
    }

    try {
        const answer=await ubsRequest("/api/usage/calculate","POST",{customer,quantity,rate});
        result.className="success";
        result.textContent="Customer ID: "+customer+" | Total usage charge: ₹"+answer.total.toFixed(2);
    } catch(error) {result.className="error";result.textContent=error.message;}
}

// Clear result when inputs change
function clearResult() {

    const result = document.getElementById("result");

    result.className = "";

    result.textContent =
        "Click Calculate Charges to see the total.";
}

function checkCustomer() {

    const customerInput = document.getElementById("customer");
    const message = document.getElementById("customerMessage");

    // Get only numbers
    let numbers = customerInput.value.replace(/\D/g, "");

    // Match customer IDs used throughout the application.
    numbers = numbers.slice(0, 15);

    // Add CUST automatically
    customerInput.value = "CUST" + numbers;

    message.style.color = "red";

    if (numbers.length === 0) {
        message.textContent = "Warning! Customer ID must contain at least 3 digits after CUST.";
    }

    else if (numbers.length < 3) {
        message.textContent =
            "Warning! Customer ID must contain at least 3 digits after CUST. Currently entered: " +
            (4 + numbers.length);
    }

    else {
        message.style.color = "green";
        message.textContent = "Valid Customer ID!";
    }
}
window.addEventListener("DOMContentLoaded", clearResult);

window.calculate=calculate;
window.clearResult=clearResult;
window.checkCustomer=checkCustomer;
})();
}


/* usage_entry/javascript.js */
if (["saved_usage.html", "enter_usage.html"].includes(UBS_PAGE)) {
(() => {
// GET HTML ELEMENTS

const form = document.getElementById("usageform");
const table = document.getElementById("usagetable");

// GET SAVED DATA

let usageData = UBS_DATA.usage || [];

// CUSTOMER NAME DISPLAY

function showcustomername() {

    let customername =
        document.getElementById("customername").value.trim();

    document.getElementById("result").innerText =
        customername ? "Welcome " + customername : "";

}


// USAGE ID VALIDATION

function checkusage_id() {

    let usage_id =
        document.getElementById("usage_id").value.toUpperCase();

    document.getElementById("usage_id").value = usage_id;

    let message =
        document.getElementById("usage_idmessage");

    let usagepattern = /^CUST[0-9]{3,15}$/;

    if (usage_id === "") {

        message.innerText = "";

    }

    else if (!usagepattern.test(usage_id)) {

        message.innerText =
            "Please enter valid ID. Example: CUST001";

        message.style.color = "red";

    }

    else {

        message.innerText = "Usage ID is valid";

        message.style.color = "green";

    }

}


// SAVE USAGE RECORD

if (form) {

    form.addEventListener("submit", async function(event) {

        event.preventDefault();

        const usage_id =
            document.getElementById("usage_id").value.trim().toUpperCase();

        const customer =
            document.getElementById("customername").value.trim();

        const product =
            document.getElementById("product").value.trim();

        const quantity =
            document.getElementById("quantity").value;

        const fromDate =
            document.getElementById("fromDate").value;

        const toDate =
            document.getElementById("toDate").value;

        const usagepattern = /^CUST[0-9]{3,15}$/;

        if (!usagepattern.test(usage_id)) {
            alert("Please enter a valid Usage ID.");
            return;
        }

        if (!customer || !product || !quantity || !fromDate || !toDate) {
            alert("Please fill all fields.");
            return;
        }

        if (Number(quantity) <= 0 || !Number.isFinite(Number(quantity))) {
            alert("Please enter a valid quantity.");
            return;
        }

        if (new Date(fromDate) > new Date(toDate)) {
            alert("From date cannot be greater than To date.");
            return;
        }

        let record = {
            usage_id: usage_id,
            customer: customer,
            product: product,
            quantity: quantity,
            fromDate: fromDate,
            toDate: toDate
        };

        try { usageData=await ubsRequest("/api/usage","POST",record); }
        catch(error){ alert(error.message); return; }

        alert("Usage record saved successfully!");

        form.reset();

        document.getElementById("result").innerText = "";
        document.getElementById("usage_idmessage").innerText = "";

        displayUsage();

    });

}


// HTML OUTPUT ESCAPING

function escapeHTML(value) {

    return String(value).replace(/[&<>"']/g, function(char) {

        return {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        }[char];

    });

}


// DISPLAY RECORDS WHEN PAGE LOADS

document.addEventListener("DOMContentLoaded", function() {

    displayUsage();

});


document.getElementById("usage_id")?.addEventListener("input", function() {

    this.value = this.value.toUpperCase();

});
document.getElementById("quantity")?.addEventListener("input", function () {
    this.value = this.value.replace(/[^0-9]/g, "");
});
// DISPLAY SAVED RECORDS

function displayUsage() {

    if (!table) {
        return;
    }

    let selectedProduct =
        document.getElementById("ProductFilter")?.value || "";

    table.innerHTML = "";

    let filteredData = usageData.filter(function(item) {

        const cid=document.getElementById("customer")?.value || "";
        return (!cid || item.usage_id===cid) && (!selectedProduct || item.product.toLowerCase()===selectedProduct.toLowerCase());

    });

    if (filteredData.length === 0) {

        table.innerHTML = `
            <tr>
                <td colspan="8">No records found</td>
            </tr>
        `;

        return;
    }

    filteredData.forEach(function(item, index) {

        let row = table.insertRow();

        row.innerHTML = `
            <td>${index + 1}</td>
            <td>${escapeHTML(item.usage_id)}</td>
            <td>${escapeHTML(item.customer)}</td>
            <td>${escapeHTML(item.product)}</td>
            <td>${escapeHTML(item.quantity)}</td>
            <td>${escapeHTML(item.fromDate)}</td>
            <td>${escapeHTML(item.toDate)}</td>
            <td>
                <button
                    type="button"
                    class="delete-btn"
                    data-ubs-click="delete-usage" data-ubs-index="${usageData.indexOf(item)}">
                    DELETE
                </button>
            </td>
        `;

    });

}
function FilterProduct() {

    displayUsage();

}
async function deleteUsage(index) {

    if (confirm("Are you sure you want to delete this record?")) {

        try { usageData=await ubsRequest("/api/usage/"+usageData[index].id,"DELETE"); }
        catch(error){ alert(error.message); return; }
        displayUsage();

    }

}
const customerFilter=document.getElementById("customer");
if(customerFilter){
  (UBS_DATA.customers||[]).forEach(c=>customerFilter.add(new Option(c.id+" - "+c.name,c.id)));
  customerFilter.addEventListener("change",displayUsage);
  const productFilter=document.getElementById("ProductFilter");
  [...new Set(usageData.map(r=>r.product))].forEach(p=>{
    if(![...productFilter.options].some(o=>o.value.toLowerCase()===p.toLowerCase())) productFilter.add(new Option(p,p));
  });
}
const usageIdInput=document.getElementById("usage_id");
usageIdInput?.addEventListener("input",()=>{
    const c=(UBS_DATA.customers||[]).find(c=>c.id===usageIdInput.value);
    if(c){document.getElementById("customername").value=c.name;showcustomername();}
});

window.checkusage_id=checkusage_id;
window.showcustomername=showcustomername;
window.deleteUsage=deleteUsage;
window.FilterProduct=FilterProduct;
})();
}


/* usage_history/customer.js */
if (["usage_history.html"].includes(UBS_PAGE)) {
(() => {
function toHistory(rows) {
    return rows.map(r=>({id:"USG-"+String(r.id).padStart(3,"0"),dbId:r.id,customerId:r.usage_id,customer:r.customer,
        period:new Date(r.fromDate+"T00:00:00").toLocaleDateString("en-US",{month:"short",year:"numeric"}),
        units:r.quantity+" units",status:r.verified?"Saved / Verified":"Pending Verification"}));
}
let usageRecords=toHistory(UBS_DATA.usage||[]);
function getAllowedRecords(){return usageRecords;}
function fillFilters(){
  for(const [id,values] of [["customer",[...new Map(usageRecords.map(r=>[r.customerId,r.customerId+" - "+r.customer])).entries()]],["period",[...new Set(usageRecords.map(r=>r.period))].map(x=>[x,x])]]){
    const el=document.getElementById(id), old=el.value;
    el.replaceChildren(new Option(id==="customer"?"All Customers":"All Periods","ALL"));
    values.forEach(([v,t])=>el.add(new Option(t,v)));
    if([...el.options].some(o=>o.value===old))el.value=old;
  }
}
fillFilters();
let displayedRecords = getAllowedRecords();

// DISPLAY TABLE FUNCTION

function displayRecords(records) {

    const table = document.getElementById("usageTable");

    table.innerHTML = "";

    // Check if records are available

    if (records.length === 0) {

        table.innerHTML = `
            <tr>
                <td colspan="6" style="text-align:center;padding:30px;">
                    No usage records found.
                </td>
            </tr>
        `;

    } else {

        records.forEach(record => {

            const row = document.createElement("tr");

            // Usage ID

            const idCell = document.createElement("td");

            idCell.textContent = record.id;

            row.appendChild(idCell);


            // Customer

            const customerCell = document.createElement("td");

            customerCell.textContent = record.customer;

            row.appendChild(customerCell);


            // Billing Period

            const periodCell = document.createElement("td");

            periodCell.textContent = record.period;

            row.appendChild(periodCell);


            // Units

            const unitsCell = document.createElement("td");

            unitsCell.textContent = record.units;

            row.appendChild(unitsCell);


            // Status

            const statusCell = document.createElement("td");

            const badge = document.createElement("span");

            const currentStatus =
                String(record.status).trim().toLowerCase();

            if (
                currentStatus.includes("saved") &&
                currentStatus.includes("verified")
            ) {

                badge.className = "status verified";

            } else if (currentStatus.includes("pending")) {

                badge.className = "status pending";

            } else {

                badge.className = "status";

            }

            badge.textContent = record.status;

            statusCell.appendChild(badge);

            row.appendChild(statusCell);

            // Action - View Details

            const actionCell = document.createElement("td");

            const viewButton = document.createElement("button");

            viewButton.className = "view-button";

            viewButton.textContent = "View Details";

            viewButton.addEventListener("click", function () {

                viewDetails(record.id);

            });

            actionCell.appendChild(viewButton);

            row.appendChild(actionCell);

            // Add row to table

            table.appendChild(row);

        });
    }
    // Update record count

    document.getElementById("recordCount").textContent =
        records.length + " Records";

    // Update footer

    document.getElementById("showingText").textContent =

        records.length === 0

            ? "Showing 0 records"

            : "Showing 1–" + records.length +
              " of " + records.length + " records";

}

// FILTER RECORDS FUNCTION

function filterRecords() {

    // Get selected customer

    const customer =document.getElementById("customer").value;

    // Get selected billing period

    const period = document.getElementById("period").value;

    // Filter customer and billing period

    displayedRecords = getAllowedRecords().filter(record => {

        const customerMatch =
            customer === "ALL" ||
            record.customerId === customer;

        const periodMatch =
            period === "ALL" ||
            record.period === period;

        return customerMatch && periodMatch;

    });

    // Display matching records

    displayRecords(displayedRecords);
    showMessage(
        displayedRecords.length + " records found."
    );

}
// RESET FILTERS FUNCTION

function resetFilters() {

    // Reset customer

    document.getElementById("customer").value = "ALL";

    // Reset billing period

    document.getElementById("period").value = "ALL";

   // Display all records

    displayedRecords = getAllowedRecords();

    displayRecords(displayedRecords);

    showMessage("Filters reset successfully!");

}
// EXPORT CSV FUNCTION

function exportCSV() {

    if (displayedRecords.length === 0) {

        showMessage("No records available to export.");

        return;

    }

    // CSV headings

    const headers = [

        "Usage ID",
        "Customer",
        "Customer ID",
        "Billing Period",
        "Units",
        "Status"
    ];

    // Convert records into rows

    const rows = displayedRecords.map(record => [
        record.id,
        record.customer,
        record.customerId,
        record.period,
        record.units,
        record.status

    ]);

    // Convert into CSV format

    const csv = [headers, ...rows]

        .map(row =>

            row.map(value =>

                '"' + ( /^[=+@\-\t\r]/.test(String(value)) ? "\x27"+String(value) : String(value) ).replace(/"/g, '""') + '"'

            ).join(",")

        ).join("\n");

    // Create CSV file

    const blob = new Blob(

        ["\uFEFF" + csv],

        { type: "text/csv;charset=utf-8;" }

    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;

    link.download = "Usage_Records.csv";

    document.body.appendChild(link);

    link.click();

    link.remove();

    URL.revokeObjectURL(url);

    showMessage("CSV exported successfully!");
}

// SYNC RECORDS FUNCTION

async function syncRecords(){
    try {usageRecords=toHistory(await ubsRequest("/api/usage"));fillFilters();filterRecords();showMessage("Records synchronized successfully!");}
    catch(error){showMessage(error.message);}
}
// VIEW DETAILS FUNCTION

function viewDetails(id) {

    // Find selected record

    const record = getAllowedRecords().find(

        item => item.id === id

    );

    if (!record) return;

    const content =
        document.getElementById("detailsContent");

    content.innerHTML = "";

    // Details to display

    const details = [

        ["Usage ID", record.id],

        ["Customer", record.customer],

        ["Customer ID", record.customerId],

        ["Billing Period", record.period],

        ["Units", record.units],

        ["Status", record.status]

    ];

    // Display each detail

    details.forEach(([label, value]) => {

        const row = document.createElement("div");

        row.className = "detail-row";


        const first = document.createElement("span");

        first.textContent = label;


        const second = document.createElement("strong");

        second.textContent = value;


        row.appendChild(first);

        row.appendChild(second);

        content.appendChild(row);

    });

    // Open popup

    document.getElementById("detailsModal").style.display = "flex";

}
// CLOSE DETAILS POPUP

function closeModal() {

    document.getElementById("detailsModal").style.display = "none";

}

// Close popup when clicking outside

document.getElementById("detailsModal").addEventListener(

    "click",

    function(event) {

        if (event.target === this) {

            closeModal();

        }

    }

);

// VERIFY FOR BILLING FUNCTION

async function verifyRecords() {

    if (displayedRecords.length === 0) {

        showMessage("No records available to verify.");

        return;

    }

    const pendingRecords = displayedRecords.filter(
        record => record.status !== "Saved / Verified"
    );

    if (pendingRecords.length === 0) {

        showMessage("All shown records are already verified.");

        return;

    }

    // Confirmation

    const confirmVerify = confirm(

        "Are you sure you want to verify " +

        pendingRecords.length +

        " pending record(s) for billing?"

    );

    if (!confirmVerify) return;

    try {
        usageRecords=toHistory(await ubsRequest("/api/usage/verify","POST",{ids:pendingRecords.map(r=>r.dbId)}));
        fillFilters();filterRecords();showMessage("Records verified successfully!");
    } catch(error){showMessage(error.message);}
}

// NOTIFICATION FUNCTION

let messageTimer;

function showMessage(message) {

    const notification =
        document.getElementById("message");

    notification.textContent = message;

    notification.style.display = "block";

    clearTimeout(messageTimer);

    messageTimer = setTimeout(function() {

        notification.style.display = "none";

    }, 2500);

}

displayRecords(displayedRecords);

window.exportCSV=exportCSV;
window.syncRecords=syncRecords;
window.filterRecords=filterRecords;
window.resetFilters=resetFilters;
window.verifyRecords=verifyRecords;
window.closeModal=closeModal;
})();
}

// Bind the original HTML actions from one CSP-compatible external script.
// Only named actions are accepted; no eval or untrusted code execution.
const UBS_ACTIONS = {
  "export-csv":()=>window.exportCSV(),
  "sync-records":()=>window.syncRecords(),
  "filter-records":()=>window.filterRecords(),
  "reset-filters":()=>window.resetFilters(),
  "verify-records":()=>window.verifyRecords(),
  "close-modal":()=>window.closeModal(),
  "search-invoices":()=>window.searchInvoices(),
  "validate-user":(el,event)=>{if(window.validateUser()===false)event.preventDefault();},
  "preview-photo":()=>window.previewPhoto(),
  "change-color":()=>window.changeColor(),
  "show-username":()=>window.showUsername(),
  "check-password":()=>window.checkPassword(),
  "filter-product":()=>window.FilterProduct(),
  "usage-id":el=>{window.checkusage_id();el.value=el.value.toUpperCase();},
  "customer-name":()=>window.showcustomername(),
  "forgot-demo":(el,event)=>{event.preventDefault();alert("Email validated. Email delivery is not configured; contact your administrator to reset your password.");},
  "remove-product":el=>window.removeProduct(el),
  "add-product":()=>window.addProduct(),
  "invoice-calculate":()=>window.calculateServerTotal(),
  "print-invoice":()=>window.printinvoice(),
  "usage-calculate":(el,event)=>{event.preventDefault();window.calculate();},
  "clear-result":()=>window.clearResult(),
  "check-customer":()=>window.checkCustomer(),
  "focus-customer":el=>{if(el.value==="")el.value="CUST";window.checkCustomer();},
  "delete-usage":el=>window.deleteUsage(Number(el.dataset.ubsIndex))
};
for (const type of ["click","submit","change","input","focus","mouseover"]) {
  // Capture focus (which does not bubble) and preserve input/submit handling on forms.
  document.addEventListener(type,event=>{
    const path = event.composedPath();
    for(const el of path){
      if(!(el instanceof Element)) continue;
      const action=el.getAttribute("data-ubs-"+type);
      if(action && Object.prototype.hasOwnProperty.call(UBS_ACTIONS,action)) UBS_ACTIONS[action](el,event);
      if(event.cancelBubble)break;
    }
  },type==="focus");
}
