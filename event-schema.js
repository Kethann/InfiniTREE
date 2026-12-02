(() => {
  'use strict';
  const fields = {occasion:80,hosts:300,celebrating:300,familyContext:2000,schedule:2000,tradition:2000,contact:300,timeZone:100,replyBy:10};
  const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
  function extras(input) {
    const details = {};
    Object.entries(fields).forEach(([name, maximum]) => {
      const value = input[name] === undefined ? '' : input[name];
      if (typeof value !== 'string' || value.length > maximum) throw new Error('Invalid gathering detail: ' + name + '.');
      details[name] = value.trim();
    });
    if (details.replyBy && !validDate(details.replyBy)) throw new Error('Choose a valid RSVP deadline.');
    details.status = input.status === undefined ? 'scheduled' : input.status;
    if (!['scheduled','cancelled'].includes(details.status)) throw new Error('Choose Scheduled or Cancelled.');
    return details;
  }
  function normalize(input) {
    const details = extras(input);
    for (const [name, maximum] of Object.entries({title:150,date:10,time:5,place:200,note:2000})) {
      const value = input[name] === undefined ? '' : input[name];
      if (typeof value !== 'string' || value.trim().length > maximum) throw new Error('Enter a valid ' + name + '.');
      details[name] = value.trim();
    }
    if (!details.title) throw new Error('Enter an occasion name.');
    if (!validDate(details.date)) throw new Error('Choose a valid date.');
    if (details.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(details.time)) throw new Error('Choose a valid time.');
    if (details.time && !details.timeZone) throw new Error('Add the venue city or time zone so guests know which local time to use.');
    if (details.replyBy && details.replyBy > details.date) throw new Error('The RSVP deadline must be on or before the event date.');
    return details;
  }
  function category(event, today = new Date()) {
    if (event.status === 'cancelled') return 'cancelled';
    if (!validDate(event.date)) return 'undated';
    const localDate = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2,'0') + '-' + String(today.getDate()).padStart(2,'0');
    return event.date < localDate ? 'past' : 'upcoming';
  }
  const api = {fields,validDate,extras,normalize,category};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else window.EventData = api;
})();
