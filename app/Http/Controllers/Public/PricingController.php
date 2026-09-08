<?php

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use Inertia\Response;

class PricingController extends Controller
{
    public function __invoke(): Response
    {
        return inertia('pricing/Index');
    }
}
